"""Long Markdown read/save, persistent explorer and physical shortcut keys."""
import sys
from playwright.sync_api import sync_playwright,expect
from notes_document_acceptance import document_option


def check_project_revisions(page, notes, call, engine, text):
    owner = call("create", dict(kind="Project", title="Shared space", data={},
                                mutation_key="shared_space_"+engine))
    def publish(name):
        return call("note_import", dict(
            project_id=owner["id"], kind="JournalEntry", title=name,
            data=dict(date="2026-11-30", body=text), mutation_key=name+"_"+engine,
        ))
    def rename(note, title):
        return call("update", dict(id=note["id"], expected_revision=note["revision"],
                                   title=title, mutation_key=title+"_"+engine))

    stale, changing = publish("LoadedEarlier"), publish("Changing")
    url = sys.argv[1] + "/lifeos#notes:project:" + owner["id"]
    page.goto(url)
    explorer = notes.locator("#notes-file-explorer")
    first = explorer.get_by_role("button", name=stale["title"], exact=True)
    expect(first).to_be_visible()
    # The list predates a metadata change made by another client.
    latest = rename(stale, "LatestTitle")
    reads = []
    def track_index(request):
        if request.url.endswith("/v1/list"):
            reads.append(request.post_data_json["kind"])
    page.on("request", track_index)
    first.click()
    editor = notes.locator(".cm-content")
    expect(editor).to_be_visible()
    expect(notes.get_by_role("heading", name=latest["title"], exact=True)).to_be_visible()
    page.remove_listener("request", track_index)
    assert page.url == url
    assert sorted(reads) == ["JournalEntry", "NoteFolder"], reads

    # Change the revision between prefix and continuation twice. The first
    # conflict should reauthorize the selection, the second must stop.
    held = []
    tails = "**/api/lifeos/v1/note_read"
    page.route(tails, lambda route: held.append(route))
    with page.expect_request(tails):
        explorer.get_by_role("button", name=changing["title"], exact=True).click()
    for attempt in range(2):
        expect(notes.locator("[data-note-preview] article")).to_be_visible()
        expect(editor).to_have_count(0)
        assert len(held) == attempt + 1
        assert held[attempt].request.post_data_json["revision"] == changing["revision"]
        changing = rename(changing, "ChangingAgain"+str(attempt))
        if not attempt:
            with page.expect_request(tails):
                held[attempt].continue_()
        else:
            held[attempt].continue_()
    retry = notes.get_by_role("button", name="Retry opening note")
    expect(retry).to_be_visible()
    expect(notes.locator("[data-note-preview]")).to_have_count(0)
    expect(editor).to_have_count(0)
    assert len(held) == 2
    page.unroute(tails)

    windows = []
    def track(request):
        if request.url.endswith("/v1/get") and request.post_data_json.get("note_window"):
            windows.append(request.post_data_json["id"])
    page.on("request", track)
    retry.click()
    expect(editor).to_be_visible()
    expect(notes.get_by_role("heading", name=changing["title"], exact=True)).to_be_visible()
    page.remove_listener("request", track)
    assert windows == [changing["id"]] and page.url == url
    assert call("get", {"id": changing["id"]})["data"]["body"] == text
    print("PASS", engine, "project note refreshes its index once and stops on a second conflict", flush=True)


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
        workers=[]
        page.on("worker", lambda worker: workers.append(worker.url))
        title="Long document "+engine.name
        features="Цена $x^2$.\r\n\r\n~~~mermaid\r\nflowchart LR\r\n A-->B\r\n~~~\r\n\r\n"
        text = features + "".join(
            ("## Автор" if i == 0 else f"## Раздел {i}") + "\r\n\r\n" + "Текст. " * 32 + "\r\n\r\n"
            for i in range(180)
        ) + "End of long text.\r\n"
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
        parser="/lifeos/assets/markdown-worker.js"
        assert not any(url.endswith(parser) for url in workers), "Analyzed an incomplete body"
        tails[0].continue_()
        page.unroute("**/api/lifeos/v1/get",wait_for_get)
        editor=notes.locator(".cm-content")
        expect(editor).to_be_visible()
        expect(preview).to_have_count(0)
        expect(editor.locator(".lifeos-formula-widget math").first).to_be_visible()
        expect(notes.get_by_role("region", name="Mermaid diagrams")).to_be_visible()
        assert sum(url.endswith(parser) for url in workers)==1
        assert len(tails)==1
        assert not sections, "Changing documents repeated the task section query"
        page.remove_listener("request",track_sections)
        page.unroute("**/api/lifeos/v1/note_read")
        rendered=notes.get_by_role('heading', name=title, exact=True).bounding_box()
        assert all(abs(position[axis]-rendered[axis])<1.5 for axis in ['x','y'])
        assert explorer.evaluate("node=>node.isConnected")

        # Returning to a virtualized document must reveal the same paragraph,
        # even though its measured height changes as CodeMirror renders it.
        pane = notes.locator('[aria-label="Document"]')
        marker = pane.evaluate("""async r => {
            r.scrollTop = Math.floor(r.scrollHeight * 0.4);
            for (let i=0; i<20; i++) {
                await new Promise(resolve => requestAnimationFrame(resolve));
                const line = Array.from(r.querySelectorAll('.cm-line')).find(n => {
                    const y=n.getBoundingClientRect().top;
                    return n.textContent.includes('Раздел ') && y>125 && y<innerHeight-100;
                });
                if (line) return line.textContent.match(/Раздел [0-9]+/)[0];
            }
        }""")
        assert marker
        notes.get_by_role("button", name=sibling, exact=True).click()
        expect(notes.get_by_role("heading", name=sibling, exact=True)).to_be_visible()
        expect(editor).to_have_text("Example")
        assert pane.evaluate("node => node.scrollTop") == 0
        item.click()
        expect(editor.locator(".cm-line").filter(has_text=marker).first).to_be_in_viewport()
        assert explorer.evaluate("node=>node.isConnected")
        pane.evaluate("node => node.scrollTop = 0")
        expect(editor.locator(".lifeos-formula-widget math").first).to_be_visible()
        print("PASS Return to the same part of a long note", engine.name, flush=True)
        editor.click()
        page.keyboard.press("Control+End")
        writes=[]
        page.route("**/api/lifeos/v1/note_replace", lambda route: writes.append(route), times=1)
        with page.expect_request("**/api/lifeos/v1/note_replace"):
            page.keyboard.insert_text("done")
        expect(notes.locator("[data-save-phase]")).to_have_attribute("data-save-phase","saving")
        notes.get_by_role("button", name="Reading", exact=True).click()
        reader=notes.get_by_role("article", name="Markdown preview")
        selected=reader.locator("h2").first.element_handle()
        selected.evaluate("el => getSelection().selectAllChildren(el)")
        assert page.evaluate("getSelection().toString()")=="Автор"
        assert len(writes)==1
        with page.expect_response("**/api/lifeos/v1/note_replace") as saved:
            writes[0].continue_()
        assert saved.value.ok
        expect(notes.locator("[data-save-phase]")).to_have_attribute("data-save-phase","clean")
        assert selected.evaluate("el => el.isConnected")
        assert page.evaluate("getSelection().toString()")=="Автор"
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
        page.set_viewport_size({"width":320,"height":660})
        page.evaluate("document.documentElement.style.fontSize = '200%'")
        expect(editor).to_have_css("font-size","32px")
        assert editor.evaluate("node => node.scrollWidth <= node.clientWidth + 1")
        header_title = notes.locator("header h1").first
        expect(header_title).to_have_text("Notes")
        assert header_title.evaluate("node => node.scrollWidth <= node.clientWidth + 1")
        page.evaluate("document.documentElement.style.removeProperty('font-size')")
        expect(editor).to_have_css("font-size","16px")
        print("PASS", engine.name, "long note follows text size without clipping Notes", flush=True)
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
            page.keyboard.press("Escape")
            expect(palette).to_have_count(0)
        check_project_revisions(page, notes, call, engine.name, text)
        browser.close()
        print("PASS",engine.name,"persistent explorer, long Markdown edit and exact CRLF")
