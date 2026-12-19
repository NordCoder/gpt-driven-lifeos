import { analyzeMarkdown, noFeatures } from './markdown-analysis.mjs';

self.onmessage = ({ data: { id, source } }) => {
  try {
    self.postMessage({ id, result: analyzeMarkdown(source) });
  } catch {
    // Malformed input must never expose text in error messages or block editing.
    self.postMessage({ id, result: noFeatures });
  }
};
