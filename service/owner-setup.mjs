const headers = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
}

export function ownerSetup(request, env) {
  const url = new URL(request.url)
  if (url.pathname !== '/owner-setup') return null

  // Sites gates this private browser route. Bootstrap closes before any Telegram credentials are configured.
  const ownerId = request.headers.get('oai-authenticated-user-id')
  if (!ownerId || env.TELEGRAM_OWNER_ID || env.TELEGRAM_API_ID || env.TELEGRAM_API_HASH ||
      env.TELEGRAM_SESSION || env.TELEGRAM_MODE !== 'diagnostic' ||
      env.TELEGRAM_SITES_INGRESS !== 'accepted-private-dispatch-risk') {
    return new Response(null, {status:404, headers})
  }
  if (request.method === 'POST' && request.headers.get('origin') === url.origin) {
    return new Response(ownerId, {headers:{...headers,'content-type':'text/plain; charset=utf-8'}})
  }
  if (request.method !== 'GET') return new Response(null, {status:403, headers})

  const nonce = crypto.randomUUID()
  const page = `<!doctype html><html lang="ru"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>Настройка владельца</title>
  <h1>Настройка владельца</h1>
  <p>Скопируйте идентификатор и вставьте его в серверный secret TELEGRAM_OWNER_ID.</p>
  <button type="button" id="copy">Скопировать Site-scoped ID</button><p id="status" role="status"></p>
  <script nonce="${nonce}">
  document.getElementById('copy').onclick = async () => {
    const status = document.getElementById('status');
    try {
      const response = await fetch('/owner-setup', {method:'POST', cache:'no-store'});
      if (!response.ok) throw Error();
      await navigator.clipboard.writeText(await response.text());
      status.textContent = 'ID скопирован.';
    } catch {
      status.textContent = 'Не удалось скопировать ID. Проверьте вход и разрешение буфера обмена.';
    }
  };
  </script></html>`
  return new Response(page, {headers:{
    ...headers, 'content-type':'text/html; charset=utf-8',
    'content-security-policy':`default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
  }})
}
