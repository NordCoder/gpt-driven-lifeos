"""Optional UI regression suite: python + playwright + Chromium; no Telegram/network calls."""
import os, sys, json, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
url=sys.argv[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1360,'height':900})
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('dialog',lambda dialog:dialog.accept())
    if '--offline-bridge' in sys.argv:
        # The sandbox can forbid browser networking. Keep Chromium offline and
        # supply the real local fixture responses through a test-only adapter.
        def request(path, method='GET', headers=None, body=None):
            h=dict(headers or {})
            if method!='GET': h.update({'origin':url,'sec-fetch-site':'same-origin'})
            req=urllib.request.Request(url+path,data=None if body is None else body.encode(),headers=h,method=method)
            try:
                with urllib.request.urlopen(req,timeout=10) as r: return {'status':r.status,'text':r.read().decode()}
            except urllib.error.HTTPError as e: return {'status':e.code,'text':e.read().decode()}
        page.expose_function('__fixtureFetch',request)
        page.evaluate("""() => {window.fetch = async (path, opts={}) => {
            const r=await window.__fixtureFetch(String(path),opts.method||'GET',opts.headers||{},opts.body??null);
            return new Response(r.text,{status:r.status,headers:{'content-type':'application/json'}});
        }}""")
        page.set_content(request('/admin')['text'])
    else:
        page.goto(url+'/admin')
    page.get_by_text('Настройки загружены.',exact=True).wait_for()
    assert page.locator('#pause').is_disabled()
    page.locator('#migrate').click()
    page.get_by_text('Импорт завершён. Проверьте политику, затем включите чтение.',exact=True).wait_for()
    assert page.locator('#mode').input_value()=='allowlist'
    page.locator('#mode').select_option('denylist')
    page.locator('#enabled').check()
    page.locator('#save').click()
    page.get_by_text('Политика сохранена.',exact=True).wait_for()
    assert page.evaluate("fetch('/__fixture/stats').then(r=>r.json()).then(x=>x.catalogRequests)")==0
    page.locator('#refresh').click()
    page.get_by_text('Каталог обновлён: 6 чатов. RPC: 2',exact=True).wait_for()
    assert page.locator('#catalog .chat').count()==6
    assert page.locator('#catalog img').count()==0
    assert page.evaluate('window.__xss===undefined')
    page.locator('#search').fill('zzzzzz')
    assert page.locator('#catalog .chat').count()==0
    page.locator('#search').fill('Study')
    assert page.locator('#catalog .chat').count()==1
    page.locator('#catalog select').select_option('deny')
    page.get_by_text('Правило сохранено.',exact=True).wait_for()
    assert page.locator('#catalog .denied').count()==1
    page.locator('#search').fill('')
    assert page.locator('#catalog .chat').count()==6
    page.locator('[data-category="private"]').select_option('deny')
    page.locator('#save').click()
    page.get_by_text('Политика сохранена.',exact=True).wait_for()
    assert page.locator('#catalog .denied').count()==2
    page.locator('#kind').select_option('bot')
    page.locator('#selectAll').check()
    page.locator('#bulkDecision').select_option('deny')
    page.locator('#bulk').click()
    page.get_by_text('Массовое изменение сохранено.',exact=True).wait_for()
    assert page.locator('#catalog .denied').count()==1
    page.locator('#kind').select_option('all')
    page.locator('#pause').click()
    page.get_by_text('Чтение приостановлено.',exact=True).wait_for()
    assert page.locator('#catalog .denied').count()==6
    page.locator('#pause').click()
    page.get_by_text('Чтение возобновлено.',exact=True).wait_for()
    assert page.locator('#catalog .denied').count()==3
    assert page.evaluate("fetch('/__fixture/stats').then(r=>r.json()).then(x=>x.catalogRequests)")==1
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    assert not errors,errors
    print('PASS: actual Chromium UI + HTTP handlers + SQLite'+(' (offline fixture bridge)' if '--offline-bridge' in sys.argv else '')+': migration, enable, denylist, catalog, local search, explicit deny, category deny, bulk deny, pause/resume, XSS, mobile layout; exactly 1 catalog request')
    browser.close()
