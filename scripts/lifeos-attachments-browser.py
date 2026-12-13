"""Private attachment UI against an isolated owner and an ephemeral local R2 bucket."""
import sys
from playwright.sync_api import sync_playwright, expect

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
        browser.close()
