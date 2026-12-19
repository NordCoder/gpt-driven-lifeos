"""Long Markdown read/save, persistent explorer and physical shortcut keys."""
import sys
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    for engine in (pw.chromium,pw.webkit):
        browser=engine.launch(headless=True)
        page=browser.new_page(viewport={"width":1280,"height":760})
        page.goto(sys.argv[1]+"/lifeos#journal")
        notes=page.locator("[data-notes-workspace]")
        expect(notes).to_be_visible()
        def call(op,args):
            response=page.evaluate("""async ({op,args})=>(await fetch('/api/lifeos/v1/'+op,{
                method:'POST',headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
                body:JSON.stringify(args)})).json()""",dict(op=op,args=args))
            assert response["status"]=="ok",response.get("error")
            return response["record"]
        title="Long document "+engine.name
        text=("## Автор\r\n\r\n"+"Текст. "*32+"\r\n\r\n")*180
        assert len(text.encode())>65536
        record=call('note_import',dict(kind="JournalEntry",title=title,data=dict(date="2026-11-30",body=text),mutation_key="published_"+engine.name))
        assert record["body_omitted"] and "body" not in record["data"]
        page.reload()
        item=notes.get_by_role("button",name=title,exact=True)
        expect(item).to_be_visible()
        explorer=page.locator('#notes-file-explorer').element_handle()
        held=[]
        def wait_for_get(route):
            if route.request.post_data_json["id"]==record["id"]:
                held.append(route)
            else:
                route.continue_()
        page.route("**/api/lifeos/v1/get",wait_for_get)
        item.click()
        expect(notes.locator('[aria-label="Document"] .ui-spinner')).to_be_visible()
        assert explorer.evaluate("node=>node.isConnected")
        expect(notes.locator("header")).to_be_visible()
        assert len(held)==1
        held[0].continue_()
        page.unroute("**/api/lifeos/v1/get",wait_for_get)
        editor=notes.locator(".cm-content")
        expect(editor).to_be_visible()
        assert explorer.evaluate("node=>node.isConnected")
        editor.click()
        page.keyboard.press("Control+End")
        with page.expect_response("**/api/lifeos/v1/note_replace") as saved:
            page.keyboard.insert_text("done")
        assert saved.value.ok
        data=saved.value.json()["record"]
        assert data["body_omitted"] and data["revision"]==2
        updated=call("get",{"id":record["id"]})
        assert updated["data"]["body"]==text+"done"
        page.reload()
        expect(notes.locator(".cm-content")).to_be_visible()
        if engine==pw.chromium:
            page.keyboard.down("AltRight")
            page.keyboard.press("f")
            page.keyboard.up("AltRight")
            palette=page.get_by_role("dialog",name="Command palette")
            expect(palette).to_be_visible()
            page.keyboard.press("Escape")
            expect(palette).to_have_count(0)
            page.keyboard.press("Control+k")
            expect(palette).to_be_visible()
        browser.close()
        print("PASS",engine.name,"persistent explorer, long Markdown edit and exact CRLF")
