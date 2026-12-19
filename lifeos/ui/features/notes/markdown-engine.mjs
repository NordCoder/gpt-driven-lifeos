import { Marked } from 'marked';
import markedKatex from 'marked-katex-extension';
import katex from 'katex';
import DOMPurify from 'dompurify';
import { attachmentId } from './attachment-links.mjs';

export const mathOptions = Object.freeze({
  output: 'mathml',
  trust: false,
  throwOnError: false,
  maxExpand: 500,
  maxSize: 20,
  strict: 'ignore',
});

const mathTags = [
  'math',
  'semantics',
  'annotation',
  'mrow',
  'mi',
  'mo',
  'mn',
  'mtext',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'msub',
  'msup',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mtable',
  'mtr',
  'mtd',
  'mstyle',
  'mpadded',
  'mphantom',
  'menclose',
  'mmultiscripts',
  'mprescripts',
  'none',
];
const mathAttrs = [
  'xmlns',
  'display',
  'encoding',
  'mathvariant',
  'mathsize',
  'mathcolor',
  'stretchy',
  'fence',
  'separator',
  'symmetric',
  'minsize',
  'maxsize',
  'lspace',
  'rspace',
  'width',
  'height',
  'depth',
  'voffset',
  'columnalign',
  'rowalign',
  'columnspacing',
  'rowspacing',
  'columnlines',
  'rowlines',
  'columnspan',
  'rowspan',
  'displaystyle',
  'scriptlevel',
  'accent',
  'accentunder',
  'notation',
  'linethickness',
];
const tags = [
  'p',
  'br',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'th',
  'tr',
  'td',
  'a',
  'span',
];
const escapeHtml = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// A narrow application link adapter for Marked, not a second Markdown parser.
// Marked owns tokenization context, so fenced and inline code stay literal.
const wiki = {
  name: 'lifeosWiki',
  level: 'inline',
  start: (source) => {
    const index = source.indexOf('[[');
    return index < 0 ? undefined : index;
  },
  tokenizer(source) {
    const match = /^\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/.exec(source);
    if (!match) return undefined;
    return {
      type: 'lifeosWiki',
      raw: match[0],
      target: match[1].trim(),
      label: (match[2] || match[1]).trim(),
    };
  },
  renderer(token) {
    try {
      return (
        '<a href="#note:' +
        encodeURIComponent(token.target) +
        '">' +
        escapeHtml(token.label) +
        '</a>'
      );
    } catch {
      return escapeHtml(token.raw);
    }
  },
};

// WebKit can scan the entire remaining document for each of these block
// rules, even on a plain paragraph. Skip impossible matches only. Returning
// false delegates tokenization (including nested blocks and offsets) to Marked.
const blockStarts = {
  hr(source) {
    if (/^ {0,3}[-*_]/.test(source)) return false;
  },
  blockquote(source) {
    if (/^ {0,3}>/.test(source)) return false;
  },
  html(source) {
    if (/^ {0,3}</.test(source)) return false;
  },
  lheading(source) {
    // A Setext underline must precede the next blank line.
    const marker = /\n(?:\n| {0,3}[-=])/.exec(source);
    if (marker && marker[0] !== '\n\n') return false;
  },
};

export const markdown = new Marked(
  {
    gfm: true,
    tokenizer: blockStarts,
    renderer: {
      html: () => '',
      // Reading mode represents state as text, without admitting input elements into note HTML.
      checkbox({ checked }) {
        const state = checked ? 'Done' : 'Not done';
        const marker = checked ? 'note-task note-task-checked' : 'note-task';
        return '<span class="' + marker + '"><span class="sr-only">' + state + ' </span></span>';
      },
      image(token) {
        const id = attachmentId(token.href);
        return id
          ? '<a href="#attachment:' + id + '">' + escapeHtml(token.text || 'Attachment') + '</a>'
          : '';
      },
      link(token) {
        const id = attachmentId(token.href);
        if (!id) return false;
        return (
          '<a href="#attachment:' + id + '">' + escapeHtml(token.text || 'Attachment') + '</a>'
        );
      },
    },
  },
  markedKatex(mathOptions),
  { extensions: [wiki] },
);

function sanitize(html, full = false) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: full ? [...tags, ...mathTags] : ['span', ...mathTags],
    ALLOWED_ATTR: full
      ? ['href', 'title', 'start', 'class', ...mathAttrs]
      : ['class', 'title', ...mathAttrs],
    ALLOWED_URI_REGEXP: /^(?:https?:\/\/|#note:[^\s"'<>]+$|#attachment:los_[a-f0-9]{32}$)/i,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_ATTR: ['style'],
  });
}

export function previewMarkdown(source) {
  try {
    return sanitize(markdown.parse(source, { async: false }), true);
  } catch {
    return null;
  }
}

export function renderFormula(text, displayMode) {
  try {
    return sanitize(katex.renderToString(text, { ...mathOptions, displayMode }));
  } catch {
    return null;
  }
}
