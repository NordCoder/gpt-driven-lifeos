"""Private attachment UI against an isolated owner and an ephemeral local R2 bucket."""
import sys
import uuid
from playwright.sync_api import sync_playwright, expect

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
        page.get_by_role("button",name="Edit area",exact=True).click()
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
    if lose_receipt:
        # WebKit's intercepted requests do not reliably expose binary File
        # bodies to route.fetch(). Keep the native browser transport and
        # discard only the first successful receipt at the fetch boundary.
        page.evaluate("""() => {
            const original=window.fetch;
            const attempts=[];
            window.__attachmentReceiptTest={attempts,restore:()=>{window.fetch=original;}};
            window.fetch=async function(input,init){
                if(typeof input!=='string' || !input.endsWith('/attachment_upload'))
                    return original.call(this,input,init);
                const attempt={
                    metadata:new Headers(init.headers).get('X-LifeOS-File'),
                    bytes:Array.from(new Uint8Array(await init.body.arrayBuffer()))
                };
                attempts.push(attempt);
                const response=await original.call(this,input,init);
                attempt.http=response.status;
                attempt.receipt=await response.clone().json();
                if(attempts.length===1 && response.ok && attempt.receipt.status==='ok')
                    return new Response(JSON.stringify({unexpected:true}),{
                        status:200,headers:{'Content-Type':'application/json'}
                    });
                return response;
            };
        }""")
    try:
        upload.set_input_files({"name":name,"mimeType":"text/plain","buffer":content})
        if lose_receipt:
            retry = panel.get_by_role("button",name="Retry unconfirmed change",exact=True)
            expect(retry).to_be_visible()
            first=page.evaluate("window.__attachmentReceiptTest.attempts[0]")
            assert first["http"]==200 and first["receipt"]["status"]=="ok",first
            assert first["bytes"]==list(content),first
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
            expect(retry).to_have_count(0)
            attempts=page.evaluate("window.__attachmentReceiptTest.attempts")
            assert len(attempts)==2,attempts
            assert attempts[0]["metadata"]==attempts[1]["metadata"],attempts
            assert attempts[0]["bytes"]==attempts[1]["bytes"]==list(content),attempts
            assert attempts[1]["http"]==200 and attempts[1]["receipt"]["status"]=="ok",attempts
            assert attempts[1]["receipt"]["id"]==first["receipt"]["id"],attempts
            assert attempts[1]["receipt"]["replayed"] is True,attempts
            page.evaluate("window.__attachmentReceiptTest.restore()")
        expect(panel.get_by_role("button",name=name,exact=True)).to_be_visible()
        files=core(page,"attachment_list",{"id":record["id"]})["items"]
        assert len([item for item in files if item["name"]==name])==1
        assert core(page,"get",{"id":record["id"]})["record"]["revision"]==before["revision"]
        page.reload()
        dialog=open_record(page,record)
        panel=dialog.get_by_role("region",name="Attachments")
        panel.get_by_role("button",name="Attachments",exact=True).click()
        link=panel.get_by_role("button",name=name,exact=True)
        with page.expect_download() as downloaded:
            link.click()
        assert downloaded.value.path().read_bytes()==content
        assert downloaded.value.suggested_filename==name
        panel.get_by_role("button",name="Remove "+name,exact=True).click()
        panel.get_by_role("button",name="Delete file",exact=True).click()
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
            page.evaluate("window.__attachmentReceiptTest?.restore()")
    print("PASS private attachment UI",record["kind"],flush=True)


with sync_playwright() as pw:
    for engine, width in [(pw.chromium, 1120), (pw.webkit, 375)]:
        browser = engine.launch()
        page = browser.new_page(viewport={"width": width, "height": 812}, has_touch=width < 760)
        page.set_default_timeout(8000)
        page.goto(sys.argv[1] + "/lifeos#journal")
        note = page.evaluate("""async () => {
            const response = await fetch('/api/lifeos/v1/list', {
                method: 'POST', credentials: 'same-origin',
                headers: {'Content-Type':'application/json','X-LifeOS-Client':'1'},
                body: JSON.stringify({kind:'JournalEntry',query:'Synthetic study note',full:true,limit:50})
            });
            const result = await response.json();
            if (result.status !== 'ok') throw Error(JSON.stringify(result));
            return result.items.find(row => row.title === 'Synthetic study note');
        }""")
        assert note
        url = sys.argv[1] + "/lifeos#notes:subject:" + note["data"]["subject_id"]
        page.goto(url)
        title = page.locator("[data-notes-workspace]").get_by_role("button",name="Synthetic study note",exact=True)
        title.click()
        panel = page.get_by_role("region", name="Attachments")
        panel.get_by_role("button", name="Attachments", exact=True).click()
        name = "тест.html"
        content = b"<script>throw new Error('test')</script>"
        upload = panel.locator("input[type=file]")
        with page.expect_response("**/api/lifeos/v1/attachment_upload") as result:
            upload.set_input_files({"name": name, "mimeType": "text/html", "buffer": content})
        assert result.value.ok, result.value.status
        file_id = result.value.json()["id"]
        link = panel.get_by_role("button", name=name, exact=True)
        expect(link).to_be_visible()
        panel.get_by_role("button",name="Append link to "+name,exact=True).click()
        page.get_by_role("button",name="Reading",exact=True).click()
        embedded = page.locator("article a",has_text=name)
        expect(embedded).to_have_attribute("href","#attachment:"+file_id)
        expect(page.get_by_role("status",name="Document save status",exact=True)).to_have_attribute("data-save-phase","clean")
        page.reload()
        title.click()
        panel.get_by_role("button", name="Attachments", exact=True).click()
        expect(link).to_be_visible()
        page.get_by_role("button",name="Reading",exact=True).click()
        with page.expect_download() as downloaded:
            embedded.click()
        assert downloaded.value.path().read_bytes() == content
        assert downloaded.value.suggested_filename == name
        panel.get_by_role("button", name="Remove " + name).click()
        panel.get_by_role("button", name="Delete file").click()
        expect(link).to_have_count(0)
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
        print("PASS private file upload, reload, binary download and removal", engine.name, flush=True)
        task = next(item for item in core(page,"list",{"kind":"Task","full":True,"limit":50})["items"] if item["title"]=="Synthetic root task")
        project = next(item for item in core(page,"list",{"kind":"Project","full":True,"limit":50})["items"] if item["title"]=="Synthetic project")
        area = core(page,"get",{"id":note["area_id"]})["record"]
        for record in (task,project,area):
            verify_record_files(page,record,lose_receipt=record["kind"]=="Task")
        browser.close()
