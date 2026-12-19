import { authorize } from '../../service/authorize.mjs';
import { assets } from './assets.generated.mjs';
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";
const headers = {
  'cache-control': 'no-store',
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const files = new Map([
  ['/lifeos', ['index.html', 'text/html']],
  ['/lifeos/', ['index.html', 'text/html']],
  ['/lifeos/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/lifeos/reminder-worker.js', ['reminder-worker.js', 'text/javascript']],
  ['/lifeos/icon.svg', ['icon.svg', 'image/svg+xml']],
  ['/lifeos/assets/config.mjs', ['config.mjs', 'text/javascript']],
  ['/lifeos/assets/presets.mjs', ['presets.mjs', 'text/javascript']],
]);
files.set('/lifeos/assets/react-app.mjs', ['react-app.mjs', 'text/javascript']);
files.set('/lifeos/assets/react-app.css', ['react-app.css', 'text/css']);
for (const name of [
  'nunito-sans-latin-wght-normal.woff2',
  'nunito-sans-cyrillic-wght-normal.woff2',
]) {
  files.set('/lifeos/assets/' + name, [name, 'font/woff2']);
}
export function uiResponse(request, env) {
  const path = new URL(request.url).pathname;
  if (path !== '/lifeos' && !path.startsWith('/lifeos/')) return null;
  const res = (body, status, type = 'text/plain', policy = CSP) =>
    new Response(request.method === 'HEAD' ? null : body, {
      status,
      headers: {
        ...headers,
        'content-security-policy': policy,
        'content-type': type === 'font/woff2' ? type : type + '; charset=utf-8',
      },
    });
  try {
    authorize(request, env);
  } catch (e) {
    return res('Access denied', e.code === 'NOT_CONFIGURED' ? 503 : 401);
  }
  if (env.LIFEOS_ENABLED !== '1' || env.LIFEOS_UI_ENABLED !== '1')
    return res('LifeOS UI disabled', 503);
  if (!['GET', 'HEAD'].includes(request.method)) return res('Method not allowed', 405);
  const site = request.headers.get('sec-fetch-site');
  if (site && site === 'cross-site' && request.headers.get('sec-fetch-mode') !== 'navigate')
    return res('Access denied', 403);
  if (path === '/lifeos/assets/markdown-worker.js') {
    // Dedicated local parser. The worker needs no network or other assets.
    return res(
      assets['markdown-worker.js'],
      200,
      'text/javascript',
      "default-src 'none'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
  }
  if (path === '/lifeos/diagram-renderer') {
    // Opaque origin, no storage/network access, no navigation privileges.
    // Inline styles are permitted only inside this dedicated sandbox.
    const nonce = crypto.randomUUID().replaceAll('-', '');
    const policy =
      "default-src 'none'; script-src 'nonce-" +
      nonce +
      "'; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; " +
      "frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; " +
      "frame-ancestors 'self'; object-src 'none'; sandbox allow-scripts";
    const script = assets['diagram-frame.js'].replace(/<\/script/gi, '<\\/script');
    const body =
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="diagram-parent" content="' +
      new URL(request.url).origin +
      '"><style>body{margin:0;color:#ddd;background:#151515;font:14px system-ui}#diagram{padding:8px;overflow:auto}svg{max-width:100%;height:auto}</style></head>' +
      '<body><main id="diagram" aria-label="Mermaid diagram"></main><script nonce="' +
      nonce +
      '">' +
      script +
      '</script></body></html>';
    return new Response(request.method === 'HEAD' ? null : body, {
      status: 200,
      headers: {
        ...headers,
        'content-security-policy': policy,
        'content-type': 'text/html; charset=utf-8',
        'x-frame-options': 'SAMEORIGIN',
      },
    });
  }
  const f = files.get(path);
  if (
    path === '/lifeos/preview' ||
    path === '/lifeos/preview/' ||
    path === '/lifeos/workspace' ||
    path === '/lifeos/workspace/'
  )
    return new Response(null, { status: 302, headers: { ...headers, location: '/lifeos' } });
  if (!f) return res('Not found', 404);
  const asset = assets[f[0]];
  const body =
    f[1] === 'font/woff2' && request.method !== 'HEAD'
      ? Uint8Array.from(atob(asset), (c) => c.charCodeAt(0))
      : asset;
  if (f[0] === 'index.html') {
    // Per-document nonce, only after the existing owner and ingress checks.
    // CodeMirror's trusted generated style elements receive this nonce.
    const nonce = crypto.randomUUID().replaceAll('-', '');
    const policy =
      CSP.replace("style-src 'self'", "style-src 'self' 'nonce-" + nonce + "'") +
      '; frame-src ' +
      new URL(request.url).origin +
      '/lifeos/diagram-renderer';
    return res(body.replace('__LIFEOS_STYLE_NONCE__', nonce), 200, f[1], policy);
  }
  return res(body, 200, f[1]);
}
export function withLifeOSUI(worker) {
  return {
    ...worker,
    async fetch(request, env, ctx) {
      return uiResponse(request, env) ?? worker.fetch(request, env, ctx);
    },
  };
}
