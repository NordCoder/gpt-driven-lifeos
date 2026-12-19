import { analyzeMarkdown, needsAnalysis, noFeatures } from './markdown-analysis.mjs';

const backgroundThreshold = 24 * 1024;
const startWorker = () => new Worker('/lifeos/assets/markdown-worker.js');

// Local to one open document. Keep at most one job running and one replacement,
// even when typing faster than the worker can finish a large document.
export function createNoteAnalyzer(start = startWorker) {
  let worker = null;
  let unavailable = false;
  let running = false;
  let pending = null;
  let serial = 0;
  let timer;

  function finish(result) {
    const job = pending;
    pending = null;
    job?.complete(result);
  }

  function runLocal() {
    if (!pending) return;
    let result;
    try {
      result = analyzeMarkdown(pending.source);
    } catch {
      result = noFeatures;
    }
    finish(result);
  }

  function fallback() {
    worker?.terminate();
    worker = null;
    running = false;
    unavailable = true;
    if (pending) timer = setTimeout(runLocal, 300);
  }

  function send() {
    if (!pending || running) return;
    if (unavailable) {
      timer = setTimeout(runLocal, 300);
      return;
    }
    try {
      if (!worker) {
        worker = start();
        worker.onerror = worker.onmessageerror = fallback;
        worker.onmessage = ({ data }) => {
          running = false;
          if (data.id === pending?.id) finish(data.result);
          else send();
        };
      }
      running = true;
      worker.postMessage({ id: pending.id, source: pending.source });
    } catch {
      fallback();
    }
  }

  return {
    read(source, complete) {
      clearTimeout(timer);
      const id = ++serial;
      pending = { id, source, complete };
      if (source.length < backgroundThreshold) runLocal();
      else if (!needsAnalysis(source)) finish(noFeatures);
      else send();
      return () => {
        if (pending?.id !== id) return;
        pending = null;
        clearTimeout(timer);
      };
    },
    dispose() {
      pending = null;
      clearTimeout(timer);
      worker?.terminate();
      worker = null;
      running = false;
    },
  };
}
