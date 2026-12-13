import mermaid from 'mermaid';
import DOMPurify from 'dompurify';

const parentOrigin = document.querySelector('meta[name="diagram-parent"]').content;
const output = document.getElementById('diagram');
let busy = false;

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  theme: 'dark',
  maxTextSize: 6000,
  maxEdges: 120,
  suppressErrorRendering: true,
  secure: [
    'secure',
    'securityLevel',
    'startOnLoad',
    'maxTextSize',
    'maxEdges',
    'htmlLabels',
    'flowchart',
    'theme',
    'suppressErrorRendering',
  ],
});

window.addEventListener('message', async (event) => {
  const { type, id, source } = event.data || {};
  if (
    event.source !== window.parent ||
    event.origin !== parentOrigin ||
    type !== 'lifeos-diagram-render' ||
    !/^[a-f0-9-]{36}$/.test(id || '') ||
    typeof source !== 'string' ||
    source.length > 6000 ||
    busy
  )
    return;
  busy = true;
  try {
    // No per-diagram config override or user-supplied click callbacks.
    if (/^\s*---(?:\r?\n|$)/.test(source) || source.includes('%%{'))
      throw new Error('Unsupported diagram configuration');
    const { svg } = await mermaid.render('diagram_' + id.replaceAll('-', ''), source);
    const safe = DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        'script',
        'foreignObject',
        'image',
        'iframe',
        'a',
        'use',
        'animate',
        'animateMotion',
        'animateTransform',
        'set',
      ],
      FORBID_ATTR: ['href', 'xlink:href'],
      ALLOW_DATA_ATTR: false,
    });
    output.innerHTML = safe;
    if (!output.querySelector('svg')) throw new Error('Invalid diagram output');
    // No bindFunctions call: only inert SVG is displayed.
    window.parent.postMessage(
      { type: 'lifeos-diagram-result', id, ok: true, height: output.scrollHeight },
      parentOrigin,
    );
  } catch {
    output.textContent = 'Diagram unavailable. Check Mermaid syntax and configuration.';
    window.parent.postMessage({ type: 'lifeos-diagram-result', id, ok: false }, parentOrigin);
  } finally {
    busy = false;
  }
});
