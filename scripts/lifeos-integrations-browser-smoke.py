"""Local Chromium acceptance via actual worker UI/API wrappers and SQLite fixture, never production."""
import os,sys,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
url=sys.argv[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1360,'height':900},color_scheme='light')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    if '--bridge' in sys.argv:
        # Sandbox Chromium may block loopback navigation. Use real HTTP responses through
        # an offline bridge; asset CSP/identity is separately checked by HTTP tests.
        def request(path,method='GET',headers=None,body=None):
            h=dict(headers or {})
            if method=='POST': h.update({'origin':url,'sec-fetch-site':'same-origin'})
            q=urllib.request.Request(url+path,data=None if body is None else body.encode(),headers=h,method=method)
            try:
                with urllib.request.urlopen(q,timeout=10) as r: return {'status':r.status,'text':r.read().decode()}
            except urllib.error.HTTPError as e:return {'status':e.code,'text':e.read().decode()}
        page.expose_function('__fixtureFetch',request)
        import re
        html=request('/lifeos')['text'];html=re.sub(r'<script[^>]*>.*?</script>','',html);html=re.sub(r'<link[^>]*stylesheet[^>]*>','',html)
        page.set_content(html)
        page.add_style_tag(content=request('/lifeos/assets/style.css')['text'])
        page.evaluate("""() => {window.fetch = async (path,opts={}) => {const r=await window.__fixtureFetch(String(path),opts.method||'GET',opts.headers||{},opts.body??null);return new Response(r.text,{status:r.status,headers:{'content-type':'application/json'}})};if(!crypto.randomUUID)crypto.randomUUID=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');}""")
        config=request('/lifeos/assets/config.mjs')['text'].replace('export ','');presets=request('/lifeos/assets/presets.mjs')['text'].replace('export ','');app=request('/lifeos/assets/app.mjs')['text'];app=re.sub(r'^import .*?;\n','',app,flags=re.M)
        page.evaluate('() => {\n'+config+'\n{\n'+presets+'\n{\n'+app+'\n}\n}\n}')
    else:
        page.goto(url+'/lifeos/workspace',wait_until='domcontentloaded')
    def nav(name):
        entry=page.locator('#navigation button').filter(has=page.get_by_text(name,exact=True))
        if not entry.is_visible():
            page.locator('#navigation summary').click()
        entry.click()
        page.get_by_role('heading',name=name,level=1,exact=True).wait_for()
    def block(name): return page.locator('article.block').filter(has=page.get_by_role('heading',name=name,level=2,exact=True))
    page.get_by_role('heading',name='Обзор',exact=True).wait_for()
    nav('Контекст и интеграции')
    block('Markdown-контекст').get_by_role('button',name='Synthetic context',exact=True).wait_for()
    assert block('Markdown-контекст').get_by_role('link').first.get_attribute('href')=='https://drive.google.com/file/d/Synthetic_Drive123/view'
    block('Состояние источников').get_by_text('Частично',exact=True).wait_for()
    block('Незавершённые внешние операции').get_by_role('button',name='Synthetic publication',exact=True).wait_for()
    block('Внешние ссылки').get_by_role('button',name='Synthetic Telegram source',exact=True).wait_for()
    page.get_by_role('button',name='+ Документ контекста',exact=True).click()
    page.get_by_label('Название',exact=True).fill('Browser context')
    page.get_by_label('Drive ID',exact=True).fill('Browser_Drive123')
    page.get_by_label('Роль',exact=True).select_option('preferences')
    page.get_by_role('button',name='Сохранить',exact=True).click()
    block('Markdown-контекст').get_by_role('button',name='Browser context',exact=True).wait_for()
    page.get_by_role('button',name='+ Документ контекста',exact=True).click()
    page.get_by_label('Название',exact=True).fill('Duplicate context')
    page.get_by_label('Drive ID',exact=True).fill('Browser_Drive123')
    page.get_by_label('Роль',exact=True).select_option('profile')
    page.get_by_role('button',name='Сохранить',exact=True).click()
    page.locator('#form-error').get_by_text('IDENTITY_CONFLICT',exact=False).wait_for()
    page.get_by_role('button',name='Отмена',exact=True).click()
    assert page.get_by_role('button',name='Сохранить как страницу',exact=True).count()==0
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors
    print('PASS: Stage 05 Chromium context registry, source links, partial state, unresolved write, duplicate guard, mobile'+(' (offline HTTP bridge)' if '--bridge' in sys.argv else ''))
    browser.close()
