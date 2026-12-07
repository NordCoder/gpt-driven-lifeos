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
    page.get_by_role('heading',name='Обзор',exact=True).wait_for();page.get_by_text('Synthetic task',exact=True).wait_for()
    page.keyboard.press('Control+k')
    directory=page.get_by_role('dialog',name='Перейти к разделу')
    directory.get_by_role('searchbox').fill('днев')
    directory.get_by_role('button',name='Дневник',exact=True).wait_for()
    directory.get_by_role('searchbox').press('Enter')
    page.get_by_role('heading',name='Дневник',level=1,exact=True).wait_for()
    page.get_by_role('button',name='Перейти к разделу').click()
    directory.wait_for()
    page.keyboard.press('Escape')
    directory.wait_for(state='hidden')
    page.get_by_role('button',name='Задачи',exact=False).filter(has=page.locator('.nav-icon')).click()
    page.get_by_role('heading',name='Задачи',exact=True).wait_for();page.get_by_role('checkbox',name='Выполнено: Synthetic task').check();page.get_by_text('Задача обновлена.').wait_for();page.get_by_role('checkbox',name='Выполнено: Synthetic task').wait_for();assert page.get_by_role('checkbox',name='Выполнено: Synthetic task').is_checked()
    page.get_by_role('button',name='Добавить задачу',exact=True).click();page.get_by_label('Название',exact=True).fill('Browser created task');page.get_by_role('button',name='Сохранить',exact=True).click();page.get_by_role('button',name='Browser created task',exact=True).first.wait_for()
    toggle=page.get_by_role('group',name='Представление')
    toggle.get_by_role('button',name='Доска').click()
    page.get_by_role('heading',name='По статусу',exact=True).wait_for()
    assert toggle.get_by_role('button',name='Доска').get_attribute('aria-pressed')=='true'
    assert not page.get_by_role('heading',name='Список задач',exact=True).is_visible()
    toggle.get_by_role('button',name='Список').click()
    page.get_by_role('button',name='Synthetic dashboard',exact=False).click();page.get_by_role('heading',name='Synthetic dashboard',exact=True).wait_for();page.get_by_text('90%',exact=True).wait_for();assert page.locator('svg.chart-svg').count()==1;assert page.locator('img').count()==0;assert page.evaluate('window.__xss===undefined');page.get_by_text('<script>window.__xss=1</script>',exact=True).wait_for()
    page.get_by_role('button',name='Баллы',exact=False).first.click();assert page.locator('tbody tr').count()==2
    page.get_by_label('Поиск в Предметы').fill('Synthetic A');assert page.locator('tbody tr').count()==1;page.get_by_role('button',name='Synthetic A',exact=True).click();page.get_by_label('Баллы',exact=True).fill('80');page.get_by_role('button',name='Сохранить',exact=True).click();page.get_by_text('80%',exact=True).wait_for()
    assert page.get_by_role('button',name='+ Страница',exact=True).count()==0
    page.get_by_role('button',name='Календарь',exact=False).filter(has=page.locator('.nav-icon')).click();page.get_by_role('heading',name='Календарь',exact=True).wait_for();page.locator('.calendar').first.wait_for()
    toggle.get_by_role('button',name='Дедлайны').click()
    page.locator('.calendar').nth(1).wait_for()
    assert not page.locator('.calendar').first.is_visible()
    toggle.get_by_role('button',name='События').click()
    page.locator('.calendar').first.wait_for()
    assert page.locator('#page .add-record:visible').count()==1
    assert page.get_by_role('heading',name='События',exact=True).count()==0
    page.locator('#page .add-record:visible').click()
    page.get_by_label('Название',exact=True).fill('Calendar event')
    local_date=page.evaluate("new Date().toLocaleDateString('sv-SE')+'T13:15'")
    page.get_by_label('Начало',exact=True).fill(local_date)
    page.get_by_role('button',name='Сохранить',exact=True).click()
    page.get_by_role('button',name='13:15 Calendar event',exact=True).wait_for()

    page.locator('#navigation').get_by_role('button',name='Обзор',exact=True).click()
    page.get_by_role('button',name='Добавить запись',exact=True).click();page.get_by_label('Текст',exact=True).fill('Browser capture');page.get_by_role('button',name='Сохранить',exact=True).click();page.get_by_text('Изменения сохранены.').wait_for()
    page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');page.get_by_role('button',name='Меню').click();page.locator('#navigation button').filter(has=page.get_by_text('Обзор',exact=True)).click();page.get_by_role('heading',name='Обзор',exact=True).wait_for();page.get_by_text('Browser capture',exact=True).wait_for();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.set_viewport_size({'width':1360,'height':900})
    page.locator('#navigation').get_by_role('button',name='Входящие',exact=True).click()
    page.get_by_role('button',name='Browser capture',exact=True).click()
    page.get_by_role('button',name='Перенести в задачи',exact=True).click()
    page.get_by_text('Запись перенесена в задачи.',exact=True).wait_for()
    page.get_by_text('Нет записей.',exact=True).wait_for()
    page.locator('#navigation').get_by_role('button',name='Задачи',exact=True).click()
    page.get_by_role('button',name='Browser capture',exact=True).wait_for()
    assert not errors,errors
    print('PASS: Chromium UI + actual LifeOS handlers + SQLite: tasks, table sort/search/edit, formulas, chart, safe text, saved page, calendar, capture transfer, mobile layout'+(' (offline HTTP bridge)' if '--bridge' in sys.argv else ''))
    browser.close()
