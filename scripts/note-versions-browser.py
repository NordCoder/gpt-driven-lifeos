"""Long Markdown read/save, persistent explorer and physical shortcut keys."""
import sys
from playwright.sync_api import sync_playwright,expect
from notes_document_acceptance import document_option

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
        text=("## Автор\r\n\r\n"+"Текст. "*32+"\r\n\r\n")*180 + "End of long text.\r\n"
        assert len(text.encode())>65536
        record=call('note_import',dict(kind="JournalEntry",title=title,data=dict(date="2026-11-30",body=text),mutation_key="published_"+engine.name))
        assert record["body_omitted"] and "body" not in record["data"]
        sibling="Another note "+engine.name
        call("note_import",dict(kind="JournalEntry",title=sibling,data=dict(date="2026-11-30",body="Example"),
                                mutation_key="sibling_"+engine.name))
        page.reload()
        item=notes.get_by_role("button",name=title,exact=True)
        expect(item).to_be_visible()
        explorer=page.locator('#notes-file-explorer').element_handle()
        held=[]
        tails=[]
        sections=[]
        def track_sections(request):
            if request.url.endswith("/api/lifeos/v1/list") and request.post_data_json.get("kind")=="Section":
                sections.append(request)
        page.on("request",track_sections)
        page.route("**/api/lifeos/v1/note_read", lambda route: tails.append(route))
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
        preview=notes.locator("[data-note-preview]")
        expect(preview.locator("h2")).to_have_text(title)
        assert len(held)==1
        assert held[0].request.post_data_json==dict(id=record["id"],note_window=True)
        with page.expect_request("**/api/lifeos/v1/note_read"):
            held[0].continue_()
        expect(preview).to_contain_text("Автор")
        expect(preview).not_to_contain_text("End of long text")
        expect(notes.locator('.cm-content, [contenteditable="true"]')).to_have_count(0)
        assert explorer.evaluate("node=>node.isConnected")
        assert len(tails)==1
        continuation=tails[0].request.post_data_json
        assert continuation["current"] and continuation["id"]==record["id"]
        assert continuation["revision"]==1 and continuation["cursor"]
        position=preview.get_by_role('heading', name=title, exact=True).bounding_box()
        tails[0].continue_()
        page.unroute("**/api/lifeos/v1/get",wait_for_get)
        editor=notes.locator(".cm-content")
        expect(editor).to_be_visible()
        expect(preview).to_have_count(0)
        assert len(tails)==1
        assert not sections, "Changing documents repeated the task section query"
        page.remove_listener("request",track_sections)
        page.unroute("**/api/lifeos/v1/note_read")
        rendered=notes.get_by_role('heading', name=title, exact=True).bounding_box()
        assert all(abs(position[axis]-rendered[axis])<1.5 for axis in ['x','y'])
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
        # A cold deep link starts without an explorer snapshot. Reserve the same
        # reading column before the index and the rest of the document arrive.
        for width in (1280, 390):
            page.set_viewport_size({"width":width,"height":760})
            cold=[]
            page.route("**/api/lifeos/v1/note_read", lambda route: cold.append(route))
            with page.expect_request("**/api/lifeos/v1/note_read"):
                page.reload()
            opening=page.locator("[data-note-preview]")
            expect(opening.locator("article")).to_contain_text("Текст.")
            expect(page.locator(".cm-content")).to_have_count(0)
            before=opening.locator("h2").first.bounding_box()
            assert len(cold)==1
            cold[0].continue_()
            expect(notes.locator(".cm-content")).to_be_visible()
            after=notes.get_by_role('heading', name=title, exact=True).bounding_box()
            assert all(abs(before[axis]-after[axis])<1.5 for axis in ['x','y']), (before,after)
            page.unroute("**/api/lifeos/v1/note_read")
        page.set_viewport_size({"width":1280,"height":760})
        # Simulate another device editing this note, then seeing the new revision
        # in the sibling's explorer. Reopening must never install the old editor.
        renamed="Updated elsewhere "+engine.name
        call("update",dict(id=record["id"],expected_revision=2,title=renamed,
                           mutation_key="renamed_"+engine.name))
        tree=notes.locator("#notes-file-explorer")
        tree.get_by_role("button",name=sibling,exact=True).click()
        expect(notes.get_by_role("heading",name=sibling,exact=True)).to_be_visible()
        held.clear()
        page.route("**/api/lifeos/v1/get",wait_for_get)
        with page.expect_request("**/api/lifeos/v1/get"):
            tree.get_by_role("button",name=renamed,exact=True).click()
        expect(notes.locator("[data-note-preview] h2")).to_have_text(renamed)
        expect(editor).to_have_count(0)
        expect(notes.get_by_text(title,exact=True)).to_have_count(0)
        assert len(held)==1
        interrupted=[]
        page.route("**/api/lifeos/v1/note_read",lambda route:interrupted.append(route),times=1)
        with page.expect_request("**/api/lifeos/v1/note_read"):
            held[0].continue_()
        page.unroute("**/api/lifeos/v1/get",wait_for_get)
        expect(notes.locator("[data-note-preview] article")).to_contain_text("Текст.")
        latest="Current complete body "+engine.name
        call("note_replace",dict(id=record["id"],expected_revision=3,data=dict(body=latest),
                                 mutation_key="during_read_"+engine.name))
        with page.expect_response("**/api/lifeos/v1/note_read") as stale:
            interrupted[0].continue_()
        assert stale.value.json()["error"]["code"]=="STALE_CURSOR"
        expect(editor).to_be_visible()
        expect(editor).to_have_text(latest)
        expect(notes.get_by_role("heading",name=renamed,exact=True)).to_be_visible()
        assert call("get",{"id":record["id"]})["revision"]==4
        # A metadata-only receipt must keep a verified long body and its
        # reading position. A later write must still advance from the new revision.
        long_again=call("note_replace",dict(id=record["id"],expected_revision=4,data=dict(body=text),
                              mutation_key="long_again_"+engine.name))
        assert long_again["revision"]==5
        page.reload()
        expect(editor).to_be_visible()
        original_editor=editor.element_handle()
        reader=notes.locator('[aria-label="Document"]')
        reader.evaluate("el=>el.scrollTop=950")
        expect(reader).to_have_js_property("scrollTop",950)
        reads=[]
        def track_reloads(request):
            if request.url.endswith(("/v1/get","/v1/note_read")):
                reads.append(request.url.rsplit("/",1)[-1])
        page.on("request",track_reloads)
        for expected, action, inverse in [
            (6,"Add to Favorites","Remove from Favorites"),
            (7,"Remove from Favorites","Add to Favorites"),
        ]:
            with page.expect_response("**/v1/update") as changed:
                document_option(page,action)
            receipt=changed.value.json()["record"]
            assert receipt["revision"]==expected and receipt["body_omitted"]
            document_option(page,inverse,inspect_only=True)
            assert original_editor.evaluate("el=>el.isConnected")
            expect(reader).to_have_js_property("scrollTop",950)
            assert not reads, reads
        page.remove_listener("request",track_reloads)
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
