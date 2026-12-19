"""Exercise shared editor geometry and mutation safety in both browser engines."""
import sys
import uuid
from playwright.sync_api import sync_playwright, expect
from editing_viewport_acceptance import viewport_geometry
from notes_document_acceptance import document_option, note_row, note_entry, choose_document_mode, expect_document_mode, back_to_notes


def geometry(dialog):
    expect(dialog).to_be_visible()
    assert dialog.evaluate("""el => {
        const r=el.getBoundingClientRect();
        const f=el.querySelector('.modal-footer').getBoundingClientRect();
        const s=el.querySelector('.record-composer-scroll, .project-editor-scroll');
        return r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1 &&
            f.top>=r.top-1 && f.bottom<=r.bottom+1 && el.scrollTop===0 &&
            el.scrollWidth<=el.clientWidth+1 && s &&
            s.scrollWidth===s.clientWidth && s.scrollLeft===0 &&
            getComputedStyle(s).overflowX==='hidden' &&
            getComputedStyle(s).overflowY==='auto' && s.clientHeight>0;
    }"""), dialog.bounding_box()
    assert dialog.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    assert dialog.page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def check_sizes(page, dialog, title, draft, sizes):
    for width, height in sizes:
        page.set_viewport_size({"width":width,"height":height})
        geometry(dialog)
        expect(title).to_have_value(draft)


def exercise(page, engine, touch):
    page.set_default_timeout(10000)
    start=(390,844) if touch else (1280,680)
    sizes=((320,440),(844,390),start) if touch else ((844,390),start)
    suffix=engine+(" touch " if touch else " desktop ")+uuid.uuid4().hex[:8]
    # The global composer is still tested from the task shell. The dedicated
    # notes shell owns its own scoped New document form.
    page.goto(sys.argv[1] + '/lifeos#inbox')
    def open_journal():
        add=page.get_by_role('button',name='Add record',exact=True)
        page.get_by_role('button',name='Inbox options',exact=True).click()
        add.click()
        page.get_by_role('dialog',name='Add record',exact=True).get_by_text('Note',exact=True).click()
        dialog=page.get_by_role('dialog',name='Create note',exact=True)
        expect(dialog).to_be_visible()
        return dialog

    dialog=open_journal()
    title=dialog.get_by_label('Title',exact=True)
    folder=dialog.get_by_label('Folder',exact=True)
    draft='Composer regression '+suffix
    title.fill(draft)
    assert title.evaluate('''el=>{
      const style=getComputedStyle(el);
      return style.borderTopWidth==='0px' && style.outlineStyle==='none' &&
        style.backgroundColor==='rgba(0, 0, 0, 0)' && parseFloat(style.fontSize)>=19;
    }''')
    assert dialog.locator('.modal-footer .add').evaluate('''el=>{
      const style=getComputedStyle(el);
      return style.backgroundColor==='rgb(132, 32, 62)' && style.color==='rgb(255, 255, 255)';
    }''')
    folder.fill('Composer/Regression')
    expect(folder).to_be_focused()
    assert folder.evaluate('''el=>{
      const style=getComputedStyle(el);
      return style.borderTopWidth==='1px' && style.outlineWidth==='1px' &&
        parseFloat(style.borderRadius)>=el.clientHeight/2 &&
        style.outlineOffset==='-1px' && style.backgroundColor!=='transparent' &&
        style.backgroundColor!=='rgba(0, 0, 0, 0)';
    }''')
    if touch:
        assert dialog.locator('input:not([type=checkbox]), textarea, select').evaluate_all('''fields=>
          fields.filter(el=>el.getClientRects().length).every(el=>
            parseFloat(getComputedStyle(el).fontSize)>=16 && el.getBoundingClientRect().height>=44)
        ''')
        # Shrink the available height after focus, as on iPhone with a keyboard accessory.
        folder.evaluate("el=>el.setSelectionRange(3,3)")
        form_spacing = """el=>[el,el.querySelector('h2'),el.querySelector('.modal-footer')].map(node=>{
            const style=getComputedStyle(node);
            return [style.paddingBlock,style.marginBlock,style.fontSize,node.clientWidth];
        })"""
        before_keyboard=dialog.evaluate(form_spacing)
        with viewport_geometry(page) as viewport:
            for height in (365,265):
                viewport(height,14)
                expect(dialog).to_have_attribute("data-viewport-occluded","")
                assert dialog.evaluate(form_spacing)==before_keyboard
                expect(folder).to_be_focused()
                assert folder.evaluate("""el=>{
                    const dialog=el.closest('[role=dialog]'), field=el.getBoundingClientRect();
                    const pane=dialog.querySelector('.record-composer-scroll').getBoundingClientRect();
                    const footer=dialog.querySelector('.modal-footer').getBoundingClientRect();
                    return field.top>=pane.top-1 && field.bottom<=pane.bottom+1 &&
                      pane.bottom<=footer.top+1 && footer.bottom<=visualViewport.height+15 &&
                      el.selectionStart===3 && el.selectionEnd===3;
                }""")
            viewport(265,14,1.5)
            expect(dialog).not_to_have_attribute("data-viewport-occluded","")
        expect(folder).to_have_value('Composer/Regression')
    check_sizes(page,dialog,title,draft,sizes)
    folder.scroll_into_view_if_needed()
    geometry(dialog)
    expect(folder).to_have_value('Composer/Regression')
    if touch:
        grip=dialog.locator('.mobile-task-grabber-area')
        expect(grip).to_be_visible()
        bounds=grip.bounding_box()
        x,y=bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x,y+180,steps=12)
        page.mouse.up()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role('button',name=draft,exact=False)).to_have_count(0)
        dialog=open_journal()
        title=dialog.get_by_label('Title',exact=True)
        folder=dialog.get_by_label('Folder',exact=True)
        title.fill(draft)
        folder.fill('Composer/Regression')

    # A committed create with a lost response must replay exactly the same
    # mutation, retain the locked draft and stay dismissible only after receipt.
    requests=[]
    committed=[]
    def lose(route):
        args=route.request.post_data_json
        if args.get('title')!=draft:
            route.continue_()
            return
        requests.append(args)
        if len(requests)==1:
            receipt=route.fetch().json()
            assert receipt['status']=='ok'
            committed.append(receipt['record'])
            route.fulfill(status=200,json={'unexpected':True})
        else:
            route.continue_()
    page.route('**/api/lifeos/v1/create',lose)
    dialog.get_by_role('button',name='Create',exact=True).click()
    retry=dialog.get_by_role('button',name='Retry request',exact=True)
    expect(retry).to_be_visible()
    expect(title).to_be_disabled()
    expect(folder).to_have_value('Composer/Regression')
    expect(dialog.get_by_role('button',name='Cancel',exact=True)).to_be_disabled()
    check_sizes(page,dialog,title,draft,sizes)
    page.keyboard.press('Escape')
    expect(dialog).to_be_visible()
    with page.expect_response(lambda response: response.url.endswith('/api/lifeos/v1/create')) as replay:
        retry.click()
    receipt=replay.value.json()
    assert receipt['status']=='ok' and receipt['replayed'] is True
    assert receipt['record']==committed[0]
    note_id=receipt['record']['id']
    expect(dialog).to_have_count(0)
    page.unroute('**/api/lifeos/v1/create',lose)
    assert len(requests)==2 and requests[0]==requests[1]
    notes=page.locator('[data-notes-workspace]')
    expect(notes.get_by_role('heading',name=draft,exact=True)).to_be_visible()
    assert page.url.endswith('#note:'+note_id)
    assert requests[0]['data']['folder']=='Composer/Regression'
    assert requests[0]['data']['body']==''
    choose_document_mode(page,"source")
    content=notes.locator('.cm-content')
    content.click()
    page.keyboard.insert_text('Body retained after scrolling')
    expect(content).to_have_text('Body retained after scrolling')
    expect(notes.get_by_role('status',name='Document save status',exact=True)).to_have_attribute('data-save-phase','clean')
    document_option(page,'Edit note')
    edit=page.get_by_role('dialog',name='Edit note',exact=True)
    expect(edit.get_by_label('Folder',exact=True)).to_have_value('Composer/Regression')
    expect(edit.get_by_label('Body',exact=True)).to_have_count(0)
    renamed='Composer edited '+suffix
    edit.get_by_label('Title',exact=True).fill(renamed)
    check_sizes(page,edit,edit.get_by_label('Title',exact=True),renamed,sizes)
    edit.get_by_role('button',name='Save changes',exact=True).click()
    expect(edit).to_have_count(0)
    expect(notes.get_by_role('heading',name=renamed,exact=True)).to_be_visible()
    page.reload()
    expect(notes.get_by_role('heading',name=renamed,exact=True)).to_be_visible()
    choose_document_mode(page,"reading")
    expect(notes.locator('article')).to_contain_text('Body retained after scrolling')
    back_to_notes(page)
    journal=page.locator('.journal-list')
    expect(note_row(journal,note_id)).to_have_count(1)
    expect(note_entry(journal,note_id,renamed)).to_be_visible()
    expect(journal.locator('[data-note-open]').and_(
        journal.get_by_role('button',name=renamed,exact=True)
    )).to_have_count(1)

    # All global record forms share the same bounded composer. Exercise their
    # actual fields, responsive geometry and cancel path without writing data.
    page.goto(sys.argv[1]+'/lifeos#inbox')
    add=page.get_by_role(
        'button',name='Add record',exact=True)
    menu=page.get_by_role('dialog',name='Add record',exact=True)
    for option,label in (
        ('Project','Create projects'),('Area','Create areas'),
        ('Goal','Create goals'),('Event','Create events'),
        ('Expense','Create expenses'),('Income','Create income'),
        ('Collection','Create collections'),('Page','Create page'),
        ('Note','Create note'),
    ):
        # Keep coverage of stored layouts and tables through bookmarked directories.
        if option in ('Collection','Page'):
            route='collections' if option=='Collection' else 'pages'
            page.goto(sys.argv[1]+'/lifeos#'+route)
            page.get_by_role('button',name='New '+option.lower(),exact=True).click()
        else:
            if option=='Goal':
                page.goto(sys.argv[1]+'/lifeos#areas')
                page.locator('.collection-grid').get_by_role('button',name='Study',exact=False).first.click()
                expect(page.locator('.area-detail')).to_be_visible()
                page.get_by_role('button',name='Area options',exact=True).click()
            else:
                page.goto(sys.argv[1]+'/lifeos#inbox')
                page.get_by_role('button',name='Inbox options',exact=True).click()
            add.click()
            expect(menu).to_be_visible()
            for legacy in ('Collection','Page'):
                expect(menu.get_by_text(legacy,exact=True)).to_have_count(0)
            menu.get_by_text(option,exact=True).click()
        form=page.get_by_role('dialog',name=label,exact=True)
        field=form.get_by_label('Title',exact=True)
        text='Discard '+option+' '+suffix
        field.fill(text)
        check_sizes(page,form,field,text,sizes)
        if touch and option=='Expense':
            form.get_by_role('button',name='Amount',exact=True).click()
            form.get_by_role('textbox',name='Amount',exact=True).fill('1234.56')
            form.locator('.editor-details-toggle[aria-expanded=false]').click()
            page.set_viewport_size({"width":320,"height":440})
            project=form.get_by_label('Project',exact=True)
            project.select_option(label='Synthetic project')
            expect(project.locator('option:checked')).to_have_text('Synthetic project')
            form.get_by_role('button',name='Notes',exact=True).click()
            notes=form.get_by_role('textbox',name='Notes',exact=True)
            notes.fill('Expense details')
            notes.scroll_into_view_if_needed()
            expect(notes).to_be_in_viewport()
            assert form.locator('.record-composer-scroll').evaluate("""panel=>{
                panel.scrollLeft=20;
                const bounds=panel.getBoundingClientRect();
                return panel.scrollTop>0 && panel.scrollLeft===0 &&
                  [...panel.querySelectorAll('input, select, textarea')].every(field=>{
                    const rect=field.getBoundingClientRect();
                    return rect.left>=bounds.left-1 && rect.right<=bounds.right+1;
                  });
            }""")
            geometry(form)
            page.set_viewport_size({"width":start[0],"height":start[1]})
        form.get_by_role('button',name='Cancel',exact=True).click()
        expect(form).to_have_count(0)
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")

    page.goto(sys.argv[1]+'/lifeos#habits')
    page.get_by_role('button',name='New habit',exact=True).click()
    habit=page.get_by_role('dialog',name='Create habit',exact=True)
    name=habit.get_by_label('Title',exact=True)
    name.fill('Discard habit '+suffix)
    check_sizes(page,habit,name,'Discard habit '+suffix,sizes)
    habit.get_by_role('button',name='Cancel',exact=True).click()
    expect(habit).to_have_count(0)
    print('PASS record composers, viewport rotation, draft and exact retry',engine,touch,flush=True)


with sync_playwright() as playwright:
    for engine in (playwright.chromium,playwright.webkit):
        browser=engine.launch()
        try:
            for touch in (False,True):
                width,height=(390,844) if touch else (1280,680)
                page=browser.new_page(viewport={"width":width,"height":height},has_touch=touch)
                try:
                    exercise(page,engine.name,touch)
                finally:
                    page.close()
        finally:
            browser.close()
