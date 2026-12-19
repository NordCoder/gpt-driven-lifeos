"""Private attachment UI against an isolated owner and an ephemeral local R2 bucket."""
import hashlib
import json
from urllib.parse import unquote
import sys
import traceback
import uuid
from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect
from notes_document_acceptance import document_option, note_entry, choose_document_mode, expect_document_mode, back_to_notes

def core(page, operation, args):
    return page.evaluate("""async ({operation,args}) => {
        const response = await fetch('/api/lifeos/v1/' + operation, {
            method:'POST', credentials:'same-origin',
            headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
            body:JSON.stringify(args)
        });
        const result=await response.json();
        if(result.status!=='ok') throw Error(JSON.stringify(result));
        return result;
    }""", {"operation":operation,"args":args})


def fault(page, action, **args):
    response=page.request.post(sys.argv[1]+"/__test/attachment-faults",data={"action":action,**args})
    assert response.ok, response.text()
    return response.json()


def ready(panel):
    expect(panel).to_have_attribute("data-attachment-list-phase","ready")


def settled(panel):
    expect(panel).to_have_attribute("data-attachment-phase","confirmed")
    ready(panel)


def check_replay(page, first, content=None):
    report=fault(page,"report")
    attempts=report["attempts"]
    assert report["lost"] and len(attempts)==2,report
    assert attempts[0]==first,report
    assert attempts[0]["metadata"]==attempts[1]["metadata"],report
    assert attempts[0]["sha256"]==attempts[1]["sha256"],report
    assert attempts[0]["size"]==attempts[1]["size"],report
    assert attempts[1]["http"]==200 and attempts[1]["receipt"]["status"]=="ok",report
    assert attempts[1]["receipt"]["id"]==first["receipt"]["id"],report
    assert attempts[1]["receipt"]["replayed"] is True,report
    if content is not None:
        assert first["size"]==len(content),report
        assert first["sha256"]==hashlib.sha256(content).hexdigest(),report


def open_record(page, record, navigate=True):
    base = sys.argv[1] + "/lifeos#"
    kind = record["kind"]
    if kind == "Task":
        if navigate:
            page.goto(base + "inbox")
        row = page.locator('.task-row[data-task-id="' + record["id"] + '"]')
        row.get_by_role("button",name=record["title"],exact=True).click()
        dialog = page.get_by_role("dialog",name="Edit task",exact=True)
        expect(dialog.get_by_role("button",name="Edit task name",exact=True)).to_have_text(record["title"])
    elif kind == "Project":
        page.goto(base + "project:" + record["id"])
        expect(page.locator(".project-view")).to_be_visible()
        native = page.get_by_role("combobox",name="Project options",exact=True)
        if native.count():
            native.select_option(label="Edit project")
        else:
            page.get_by_role("button",name="Project options",exact=True).click()
            page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name="Edit project",exact=True).click()
        dialog = page.get_by_role("dialog",name="Edit projects",exact=True)
    else:
        page.goto(base + "area:" + record["id"])
        expect(page.locator(".area-detail")).to_be_visible()
        native = page.get_by_role("combobox",name="Area options",exact=True)
        if native.count():
            native.select_option(label="Edit area")
        else:
            page.get_by_role("button",name="Area options",exact=True).click()
            page.get_by_role("group",name="Area options",exact=True).get_by_role("button",name="Edit area",exact=True).click()
        dialog = page.get_by_role("dialog",name="Edit areas",exact=True)
    expect(dialog).to_be_visible()
    return dialog


def verify_record_files(page, record, lose_receipt=False):
    name = record["kind"] + "-" + uuid.uuid4().hex[:8] + ".txt"
    content = b"private synthetic attachment"
    before = core(page,"get",{"id":record["id"]})["record"]
    dialog = open_record(page, record)
    panel = dialog.get_by_role("region",name="Attachments")
    panel.get_by_role("button",name="Attachments",exact=True).click()
    upload = panel.locator("input[type=file]")
    ready(panel)
    if lose_receipt:
        fault(page,"arm",operation="upload",id=record["id"])
    try:
        upload.set_input_files({"name":name,"mimeType":"text/plain","buffer":content})
        if lose_receipt:
            retry = panel.get_by_role("button",name="Retry unconfirmed change",exact=True)
            expect(retry).to_be_visible()
            expect(panel).to_have_attribute("data-attachment-phase","unknown")
            report=fault(page,"report")
            assert report["lost"] and len(report["attempts"])==1,report
            first=report["attempts"][0]
            assert first["http"]==200 and first["receipt"]["status"]=="ok",first
            committed=core(page,"attachment_list",{"id":record["id"]})["items"]
            assert any(item["id"]==first["receipt"]["id"] and item["name"]==name for item in committed)
            expect(panel.get_by_role("button",name="Add file",exact=True)).to_be_disabled()
            dialog.get_by_role("button",name="Close task",exact=True).click()
            expect(dialog).to_have_count(0)
            dialog = open_record(page,record,navigate=False)
            panel = dialog.get_by_role("region",name="Attachments")
            retry = panel.get_by_role("button",name="Retry unconfirmed change",exact=True)
            expect(retry).to_be_visible()
            retry.click()
            settled(panel)
            expect(retry).to_have_count(0)
            check_replay(page,first,content)
            fault(page,"clear")
        else:
            settled(panel)
        expect(panel.get_by_role("button",name=name,exact=True)).to_be_visible()
        files=core(page,"attachment_list",{"id":record["id"]})["items"]
        assert len([item for item in files if item["name"]==name])==1
        assert core(page,"get",{"id":record["id"]})["record"]["revision"]==before["revision"]
        page.reload()
        dialog=open_record(page,record)
        panel=dialog.get_by_role("region",name="Attachments")
        panel.get_by_role("button",name="Attachments",exact=True).click()
        ready(panel)
        link=panel.get_by_role("button",name=name,exact=True)
        with page.expect_download() as downloaded:
            link.click()
        assert downloaded.value.path().read_bytes()==content
        assert downloaded.value.suggested_filename==name
        if lose_receipt:
            fault(page,"arm",operation="remove",id=record["id"])
        panel.get_by_role("button",name="Remove "+name,exact=True).click()
        panel.get_by_role("button",name="Delete file",exact=True).click()
        if lose_receipt:
            expect(panel).to_have_attribute("data-attachment-phase","unknown")
            report=fault(page,"report")
            assert report["lost"] and len(report["attempts"])==1,report
            first=report["attempts"][0]
            assert first["http"]==200 and first["receipt"]["status"]=="ok",report
            assert not any(item["name"]==name for item in core(page,"attachment_list",{"id":record["id"]})["items"])
            expect(panel.get_by_role("button",name="Add file",exact=True)).to_be_disabled()
            panel.get_by_role("button",name="Retry unconfirmed change",exact=True).click()
            settled(panel)
            check_replay(page,first)
        else:
            settled(panel)
        expect(link).to_have_count(0)
        assert not any(item["name"]==name for item in core(page,"attachment_list",{"id":record["id"]})["items"])
        assert core(page,"get",{"id":record["id"]})["record"]["revision"]==before["revision"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        # A hash-only route change deliberately preserves an open editor.
        # Dismiss the actual inspector before exercising the next record.
        close_name = "Close task" if record["kind"] == "Task" else "Cancel"
        dialog.get_by_role("button",name=close_name,exact=True).click()
        expect(dialog).to_have_count(0)
        expect(page.locator(".task-editor-backdrop, .modal-backdrop")).to_have_count(0)
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")
    finally:
        if lose_receipt:
            fault(page,"clear")
    print("PASS private attachment UI",record["kind"],flush=True)


def verify_note_files(page, note):
    url = sys.argv[1] + "/lifeos#notes:subject:" + note["data"]["subject_id"]
    page.goto(url)
    notes = page.locator("[data-notes-workspace]")
    title = note_entry(notes,note["id"],note["title"])
    title.click()
    dialog = notes.get_by_role("dialog",name="Attachments",exact=True)
    panel = dialog.get_by_role("region",name="Attachments")
    def open_files(command="Attachments"):
        expect(panel).to_have_count(0)
        document_option(page,command)
        expect(dialog).to_be_visible()
    def close_files():
        dialog.get_by_role("button",name="Close note panel",exact=True).click()
        expect(dialog).to_have_count(0)
    open_files()
    name = "тест-" + uuid.uuid4().hex[:8] + ".html"
    content = b"<script>throw new Error('test')</script>"
    ready(panel)
    upload = panel.locator("input[type=file]")
    # Lost upload confirmation survives dismissal of the on-demand dialog.
    fault(page,"arm",operation="upload",id=note["id"])
    try:
        upload.set_input_files({"name":name,"mimeType":"text/html","buffer":content})
        expect(panel).to_have_attribute("data-attachment-phase","unknown")
        report=fault(page,"report")
        assert report["lost"] and len(report["attempts"])==1,report
        first=report["attempts"][0]
        assert first["http"]==200 and first["receipt"]["status"]=="ok",first
        file_id=first["receipt"]["id"]
        close_files()
        expect(notes.get_by_role("button",name="File change not confirmed",exact=True)).to_be_visible()
        open_files()
        panel.get_by_role("button",name="Retry unconfirmed change",exact=True).click()
        settled(panel)
        check_replay(page,first,content)
    finally:
        fault(page,"clear")
    link = panel.get_by_role("button",name=name,exact=True)
    expect(link).to_be_visible()
    if page.evaluate("matchMedia('(max-width: 760px), (pointer: coarse)').matches"):
        close_files()
        choose_document_mode(page,"source")
        editor=notes.locator(".cm-content")
        editor.click()
        editor.press("Control+Home")
        expect(notes.get_by_role("toolbar",name="Markdown tools")).to_have_count(0)
        open_files("Insert attachment at cursor")
        expect(panel.get_by_role("button",name="Insert link to "+name,exact=True)).to_be_visible()
        panel.get_by_role("button",name="Insert link to "+name,exact=True).click()
        expect(dialog).to_have_count(0)
        expect(notes.get_by_role("status",name="Document save status",exact=True)).to_have_attribute("data-save-phase","clean")
        saved=core(page,"get",{"id":note["id"]})["record"]
        expected="["+name+"](attachment:"+file_id+")"+note["data"]["body"]
        assert saved["data"]["body"]==expected,saved["data"]["body"]
        print("PASS attachment inserted at original mobile editor cursor via document menu",flush=True)
    else:
        panel.get_by_role("button",name="Append link to "+name,exact=True).click()
        expect(dialog).to_have_count(0)
    choose_document_mode(page,"reading")
    embedded = page.locator("article a",has_text=name)
    expect(embedded).to_have_attribute("href","#attachment:"+file_id)
    expect(notes.get_by_role("status",name="Document save status",exact=True)).to_have_attribute("data-save-phase","clean")
    page.reload()
    title.click()
    open_files()
    expect(link).to_be_visible()
    close_files()
    choose_document_mode(page,"reading")
    with page.expect_download() as downloaded:
        embedded.click()
    assert downloaded.value.path().read_bytes() == content
    assert downloaded.value.suggested_filename == name
    open_files()
    panel.get_by_role("button",name="Remove " + name).click()
    panel.get_by_role("button",name="Delete file").click()
    settled(panel)
    expect(link).to_have_count(0)
    close_files()
    embedded.click()
    expect(page.get_by_text("Attachment unavailable or download failed.",exact=True)).to_be_visible()
    # Restore the fixture body without leaving a stale test reference.
    page.evaluate("""async ({id,body}) => {
        const call = async (op,args) => {
            const r=await fetch('/api/lifeos/v1/'+op,{method:'POST',
              headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
              body:JSON.stringify(args)});
            const v=await r.json();if(v.status!=='ok')throw Error(JSON.stringify(v));return v;
        };
        const {record}=await call('get',{id});
        await call('update',{id,expected_revision:record.revision,
          mutation_key:'attachment_test_'+crypto.randomUUID().replaceAll('-',''),data:{body}});
    }""", {"id":note["id"],"body":note["data"]["body"]})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    print("PASS private file upload, reload, binary download and removal", flush=True)


def verify_quick_files(page, mobile):
    page.goto(sys.argv[1]+"/lifeos#inbox")
    title="Quick files "+uuid.uuid4().hex[:8]
    creates=[]

    # Drop a successful task receipt, then the second upload receipt in the fixture.
    def create(route):
        args=route.request.post_data_json
        creates.append(args)
        response=route.fetch()
        assert response.json()["status"]=="ok"
        if len(creates)==1:
            fault(page,"arm",operation="upload",id=response.json()["record"]["id"],loseAt=2)
            route.fulfill(status=200,json={"unexpected":True})
        else:
            route.fulfill(response=response)
    page.route("**/api/lifeos/v1/create",create)

    def open_form():
        expect(page.locator('.header .mobile-add')).to_have_count(0)
        if mobile:
            page.get_by_role('button',name='Quick add task',exact=True).tap()
        else:
            page.keyboard.press('q')
        dialog=page.get_by_role('dialog',name='Create task',exact=True)
        expect(dialog).to_be_visible()
        return dialog
    try:
        expect(page.locator('.inbox-unified')).to_be_visible()
    except AssertionError:
        print("Quick Add startup diagnostics",json.dumps(page.evaluate("""()=>({
            hash:location.hash,
            readyState:document.readyState,
            main:document.querySelector('.app-shell > main')?.innerText.slice(0,1500),
            heading:document.querySelector('h1')?.innerText,
            alerts:[...document.querySelectorAll('[role=alert]')].map(node=>node.innerText)
        })"""),ensure_ascii=False),flush=True)
        raise
    dialog=open_form()
    field=dialog.get_by_role("textbox",name="Task name",exact=True)
    field.fill(title)

    def menu():
        dialog.get_by_role("button",name="Add to task",exact=True).tap()
        actions=page.get_by_role("group",name="Add to task",exact=True)
        expect(actions).to_be_visible()
        assert actions.bounding_box()["height"]<150
        return actions
    if mobile:
        menu()
        page.keyboard.press('Escape')
        expect(field).to_have_value(title)
        menu().get_by_role("button",name="Description",exact=True).tap()
    else:
        dialog.get_by_role("button",name="Description",exact=True).click()
    description=dialog.get_by_role('textbox',name='Description',exact=True)
    expect(description).to_be_focused()
    description.fill("description with files")

    def attach(files):
        owner=menu() if mobile else dialog
        with page.expect_file_chooser() as picker:
            button=owner.get_by_role('button',name='Attachment',exact=True)
            if mobile: button.tap()
            else: button.click()
        picker.value.set_files(files)

    def file(name,content):
        return {"name":name,"mimeType":"application/octet-stream","buffer":content}
    attach([file('empty.bin',b'')])
    expect(dialog.get_by_role('alert')).to_contain_text('4 MiB')
    expect(dialog.get_by_role('button',name='Add task',exact=True)).to_be_disabled()
    attach([file("one.custom",b"one"),file("discard.tmp",b"unused"),file("two.bin",b"two")])
    dialog.get_by_role('button',name='Remove discard.tmp',exact=True).click()
    expect(dialog.get_by_role("alert")).to_have_count(0)
    if mobile:
        dialog.get_by_role('button',name='Close quick add',exact=True).tap()
        expect(dialog).to_have_count(0)
        dialog=open_form()
        expect(field).to_have_value('')
        expect(dialog.get_by_role('group',name='Task attachments')).to_have_count(0)
        dialog.get_by_role('button',name='Close quick add',exact=True).tap()
        header=page.locator('.header')
        if header.get_by_role('combobox',name='Inbox options').count():
            header.get_by_role('combobox',name='Inbox options').select_option(label='Task drafts')
        else:
            header.get_by_role('button',name='Inbox options').tap()
            page.get_by_role('button',name='Task drafts').tap()
        page.get_by_role('dialog',name='Task drafts').get_by_role('button',name=title,exact=True).tap()
        expect(field).to_have_value(title)
        expect(description).to_have_value("description with files")
        page.set_viewport_size({"width":320,"height":620})
    expect(dialog.get_by_role("button",name="Remove one.custom",exact=True)).to_be_visible()
    assert dialog.evaluate("node=>node.scrollWidth<=node.clientWidth+1")
    assert not creates
    dialog.get_by_role('button',name='Add task',exact=True).click()
    dialog.get_by_role("button",name="Retry request",exact=True).click()
    expect(dialog.get_by_role("alert")).to_contain_text("Task saved")
    retry=dialog.get_by_role("button",name="Retry upload",exact=True)
    expect(retry).to_be_in_viewport()
    expect(field).to_be_disabled()
    retry.click()
    expect(dialog).to_have_count(0)
    assert len(creates)==2 and creates[0]==creates[1] and "files" not in creates[0]
    report=fault(page,"report")
    assert report["lost"] and report["attempts"][-1]["receipt"]["replayed"]
    uploads=[json.loads(unquote(row["metadata"])) for row in report["attempts"]]
    assert [row["name"] for row in uploads]==["one.custom","two.bin","two.bin"]
    assert uploads[1]==uploads[2] and uploads[1]["mutation_key"]!=uploads[0]["mutation_key"]
    tasks=core(page,"list",{"kind":"Task","query":title,"full":True,"limit":50})["items"]
    assert len(tasks)==1 and tasks[0]["data"]["description"]=="description with files"
    assert all(row["id"]==tasks[0]["id"] for row in uploads)
    files=core(page,"attachment_list",{"id":tasks[0]["id"]})["items"]
    assert sorted(row["name"] for row in files)==["one.custom","two.bin"]

    # A rejected upload must leave the saved task usable without a retry.
    fault(page,"clear")
    page.unroute("**/api/lifeos/v1/create",create)
    dialog=open_form()
    expect(field).to_have_value("")
    expect(dialog.get_by_role("group",name="Task attachments")).to_have_count(0)
    field.fill(title+" rejected")
    attach([file("rejected.bin",b"bad")])
    page.route("**/api/lifeos/v1/attachment_upload",lambda route:route.fulfill(
        status=400,json={"status":"error","error":{"code":"INVALID_ARGUMENT"}}
    ),times=1)
    dialog.get_by_role("button",name="Add task",exact=True).click()
    expect(dialog.get_by_role("alert")).to_contain_text("Task saved")
    dialog.get_by_role("button",name="Skip remaining").click()
    expect(dialog).to_have_count(0)
    tasks=core(page,"list",{"kind":"Task","query":title+" rejected","full":True,"limit":50})["items"]
    assert len(tasks)==1
    assert not core(page,"attachment_list",{"id":tasks[0]["id"]})["items"]


def discover(page):
    page.goto(sys.argv[1]+"/lifeos#journal")
    note=next(item for item in core(page,"list",{"kind":"JournalEntry","query":"Synthetic study note","full":True,"limit":50})["items"] if item["title"]=="Synthetic study note")
    task=next(item for item in core(page,"list",{"kind":"Task","full":True,"limit":50})["items"] if item["title"]=="Synthetic root task")
    project=next(item for item in core(page,"list",{"kind":"Project","full":True,"limit":50})["items"] if item["title"]=="Synthetic project")
    area=core(page,"get",{"id":note["area_id"]})["record"]
    return (note,task,project,area)


failures=[]
with sync_playwright() as pw:
    for engine, width in [(pw.chromium,1120),(pw.webkit,375)]:
        browser=engine.launch()
        try:
            discovery=browser.new_page(viewport={"width":width,"height":812},has_touch=width<760)
            try:
                records=discover(discovery)
            finally:
                discovery.close()
            for record in (*records, {"kind":"QuickAdd"}):
                label=engine.name+"-"+record["kind"]
                page=browser.new_page(viewport={"width":width,"height":812},has_touch=width<760)
                page.set_default_timeout(8000)
                print("START attachment acceptance",label,flush=True)
                try:
                    page.goto(sys.argv[1]+"/lifeos#journal")
                    fault(page,"clear")
                    if record["kind"]=="QuickAdd":
                        verify_quick_files(page, width<760)
                    elif record["kind"]=="JournalEntry":
                        # Read the current revision rather than reuse a stale fixture snapshot.
                        verify_note_files(page,core(page,"get",{"id":record["id"]})["record"])
                    else:
                        verify_record_files(page,record,lose_receipt=record["kind"]=="Task")
                    print("PASS attachment acceptance",label,flush=True)
                except Exception as error:
                    failures.append(label)
                    traceback.print_exc()
                    try:
                        output=Path(os.environ.get("BROWSER_ARTIFACTS","test-results/browser"))
                        output.mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(output/("attachments-"+label+".png")))
                    except Exception:
                        traceback.print_exc()
                finally:
                    page.close()
        finally:
            browser.close()
if failures:
    raise AssertionError("Failed attachment cases: "+", ".join(failures))
