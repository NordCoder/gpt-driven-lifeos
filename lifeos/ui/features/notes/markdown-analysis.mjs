import { markdown } from './markdown-engine.mjs';

export const noFeatures = Object.freeze({ formulas: [], diagrams: [] });

function hasMath(source) {
  const first = source.indexOf('$');
  return first >= 0 && source.includes('$', first + 1);
}

function hasDiagrams(source) {
  return /mermaid/i.test(source);
}

export function needsAnalysis(source) {
  return hasMath(source) || hasDiagrams(source);
}

// One pass even when a document contains both formulas and diagrams.
export function analyzeMarkdown(source) {
  const math = hasMath(source);
  const diagrams = hasDiagrams(source);
  if (!math && !diagrams) return noFeatures;
  const tokens = markdown.lexer(source);
  return {
    formulas: math ? formulaRanges(source, tokens) : [],
    diagrams: diagrams ? diagramSources(tokens) : [],
  };
}

// Derive offsets only from exact raw token spans returned by Marked. Never
// scan arbitrary substrings or transform the document to a rich-text model.
// Nested/non-contiguous tokens are left in Source and fully rendered in Reading.
function formulaRanges(source, tokens) {
  const ranges = [];
  let offset = 0;
  for (const token of tokens) {
    if (source.slice(offset, offset + token.raw.length) !== token.raw) break;
    if (token.type === 'blockKatex') {
      const raw = token.raw.replace(/\n+$/, '');
      if (token.text.length <= 2048)
        ranges.push({
          from: offset,
          to: offset + raw.length,
          text: token.text,
          display: token.displayMode,
          block: true,
        });
    } else if (token.type === 'paragraph' && token.raw.startsWith(token.text)) {
      let position = offset;
      for (const inline of token.tokens || []) {
        if (source.slice(position, position + inline.raw.length) !== inline.raw) break;
        if (inline.type === 'inlineKatex' && inline.text.length <= 2048) {
          ranges.push({
            from: position,
            to: position + inline.raw.length,
            text: inline.text,
            display: inline.displayMode,
            block: false,
          });
        }
        position += inline.raw.length;
      }
    }
    offset += token.raw.length;
    if (ranges.length >= 100) break;
  }
  return ranges.slice(0, 100);
}

function diagramSources(tokens) {
  const blocks = [];
  markdown.walkTokens(tokens, (token) => {
    if (
      token.type === 'code' &&
      token.lang?.trim().toLowerCase() === 'mermaid' &&
      blocks.length < 8
    )
      blocks.push(token.text);
  });
  return blocks;
}
