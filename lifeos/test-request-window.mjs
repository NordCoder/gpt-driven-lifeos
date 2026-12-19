import { JSDOM } from 'jsdom';

// Run the real React hook and client in an isolated browser. The test owns
// each response so it can also exercise overlap, retry and unknown outcomes.
export function createRequestWindow(t) {
  const dom = new JSDOM('<div id="root"></div>', {
    runScripts: 'outside-only',
    url: 'https://lifeos.test/lifeos',
  });
  const win = dom.window;
  // Async act posts to MessageChannel. JSDOM does not supply or close Node ports.
  const channels = [];
  win.MessageChannel = class extends MessageChannel {
    constructor() {
      super();
      channels.push(this);
    }
  };
  t.after(() => {
    win.unmount?.();
    win.close();
    for (const { port1, port2 } of channels) {
      port1.close();
      port2.close();
    }
  });
  const requests = [];
  win.fetch = (url, options) =>
    new Promise((resolve) =>
      requests.push({
        op: url.split('/').at(-1),
        body: options.body,
        signal: options.signal,
        finish: (payload) => resolve({ ok: true, status: 200, json: async () => payload }),
      }),
    );
  return { win, requests };
}
