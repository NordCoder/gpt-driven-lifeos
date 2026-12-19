"""Real editor input, save receipts and navigation recovery; no mock editor."""
import uuid
from playwright.sync_api import expect


def note_row(workspace, note_id):
    return workspace.locator('[data-note-id="'+note_id+'"]')


def note_entry(workspace, note_id, title):
    row=note_row(workspace,note_id)
    return row.get_by_role("button",name=title,exact=True).and_(row.locator("[data-note-open]"))


def folder_row(workspace, path):
    return workspace.locator('[data-folder-path="'+path+'"] > [data-folder-row]')


def document_option(page, label, disabled=False, inspect_only=False):
    notes=page.locator("[data-notes-workspace]")
    native=notes.get_by_role("combobox",name="Document options",exact=True)
    trigger=notes.get_by_role("button",name="Document options",exact=True)
    # The read-only prefix already has a heading. Wait for the real controls
    # before deciding which interaction the current platform exposes.
    control=native.or_(trigger)
    expect(control).to_have_count(1)
    expect(control).to_be_visible()
    expect(notes.locator("[data-note-preview]")).to_have_count(0)
    if native.count():
        option=native.locator("option").filter(has_text=label)
        expect(option).to_have_count(1)
        if disabled:
            expect(option).to_be_disabled()
        else:
            expect(option).to_be_enabled()
            if not inspect_only:
                native.select_option(label=label)
        return
    trigger.click()
    panel=page.get_by_role("group",name="Document options",exact=True)
    action=panel.get_by_role("button",name=label,exact=True)
    if disabled:
        expect(action).to_be_disabled()
    else:
        expect(action).to_be_enabled()
        if not inspect_only:
            action.click()
            expect(panel).to_have_count(0)
            return
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)


def expect_document_mode(page, mode):
    document=page.locator("[data-notes-workspace] [data-document-mode]")
    expect(document).to_have_attribute("data-document-mode",mode)
    if mode!="reading":
        expect(document.locator(".cm-editor")).to_have_attribute("data-editor-mode",mode)


def choose_document_mode(page, mode):
    notes=page.locator("[data-notes-workspace]")
    document=notes.locator("[data-document-mode]")
    current=document.get_attribute("data-document-mode")
    if mode!=current:
        if mode=="reading":
            notes.get_by_role("button",name="Reading",exact=True).click()
        else:
            document_option(page,{"live":"Live Preview","source":"Source"}[mode])
    expect_document_mode(page,mode)


def back_to_notes(page):
    document_option(page,"Back to notes")


def verify_explorer_preserves_editor(page, notes, content, original):
    expect(page.locator(".app-shell")).to_have_class("app-shell is-notes-workspace")
    expect(page.locator(".sidebar, .mobile-nav, .header")).to_have_count(0)
    toggle=notes.get_by_role("button",name="Toggle file explorer",exact=True)
    explorer=notes.get_by_role("complementary",name="Documents")
    expect(toggle).to_be_enabled()
    initial=toggle.get_attribute("aria-expanded")
    editor=content.element_handle()
    toggle.click()
    expect(toggle).to_have_attribute("aria-expanded","false" if initial=="true" else "true")
    if initial=="true":
        expect(explorer).not_to_be_visible()
    else:
        expect(explorer).to_be_visible()
        expect(notes.locator("[aria-label='Document']")).to_have_attribute("inert","")
    toggle.click()
    expect(toggle).to_have_attribute("aria-expanded",initial)
    assert content.evaluate("(node, previous) => node === previous",editor)
    expect(content).to_have_text(original)
    expect_document_mode(page,"source")
    editor.dispose()
    print("PASS explorer toggle preserves mounted editor and document mode",flush=True)


def verify_document_editor(page, record, core):
    notes = page.locator("[data-notes-workspace]")
    content = notes.locator(".cm-content")
    phase = notes.get_by_role("status", name="Document save status", exact=True)
    entry = note_entry(notes,record["id"],record["title"])
    original = record["data"]["body"]
    note_id = record["id"]
    marker = " Кириллица"
    expect_document_mode(page,"live")
    expect(content).to_be_visible()
    # Source and Live Preview share the same underlying editor state.
    choose_document_mode(page,"source")
    expect(content).to_have_text(original)
    expect(phase).to_have_attribute("data-save-phase", "clean")
    verify_explorer_preserves_editor(page, notes, content, original)
    requests = []

    def lost_receipt(route):
        args = route.request.post_data_json
        if args.get("id") != note_id:
            route.continue_()
            return
        requests.append(args)
        if len(requests) == 1:
            # This is an idempotent mutation: retrying ECONNRESET uses the
            # same request/key, not a second write.
            response = route.fetch(max_retries=1)
            assert response.json()["status"] == "ok"
            route.fulfill(status=200, json={"unexpected": True})
        else:
            route.continue_()

    page.route("**/api/lifeos/v1/update", lost_receipt)
    try:
        # Fixture body is one line. Real keyboard input exercises CodeMirror,
        # not direct DOM writes or a replacement of the editor state.
        content.click()
        content.press("End")
        page.keyboard.insert_text(marker)
        expect(content).to_have_text(original + marker)
        expect(phase).to_have_attribute("data-save-phase", "unknown")
        document_option(page,"Edit note",disabled=True)
        document_option(page,"Delete note",disabled=True)
        # A second edit must not change the already-submitted frozen request.
        content.press("End")
        page.keyboard.insert_text(" draft")
        expected = original + marker + " draft"
        expect(content).to_have_text(expected)
        back_to_notes(page)
        expect(entry).to_be_visible()
        recovery = page.locator("details").filter(has=page.get_by_text("Unsaved note drafts (1)", exact=True))
        expect(recovery).to_be_visible()
        assert page.evaluate("sessionStorage.getItem('lifeos.note-drafts.v1') !== null")
        # Reload destroys the React registry and CodeMirror instance.
        # The new page must restore the exact unknown request from its own
        # tab checkpoint, not silently generate a new mutation.
        def accept_unload(dialog):
            assert dialog.type == "beforeunload"
            dialog.accept()
        page.on("dialog", accept_unload)
        try:
            page.reload()
        finally:
            page.remove_listener("dialog", accept_unload)
        expect(recovery).to_be_visible()
        assert len(requests) == 1
        entry.click()
        expect(phase).to_have_attribute("data-save-phase", "unknown")
        choose_document_mode(page,"source")
        expect(content).to_have_text(expected)
        notes.get_by_role("button", name="Retry save", exact=True).click()
        expect(phase).to_have_attribute("data-save-phase", "clean")
        assert len(requests) == 3, requests
        assert requests[0] == requests[1]
        assert requests[2]["mutation_key"] != requests[0]["mutation_key"]
        assert requests[2]["expected_revision"] == requests[0]["expected_revision"] + 1
        assert requests[2]["data"] == {"body": expected}
        saved = core("get", {"id": note_id})["record"]
        assert saved["data"]["body"] == expected
        assert saved["revision"] == record["revision"] + 2
        assert page.evaluate("sessionStorage.getItem('lifeos.note-drafts.v1') === null")
    finally:
        page.unroute("**/api/lifeos/v1/update", lost_receipt)

    # Remote changes must be reflected without another user write. The
    # actual workspace refresh is triggered by its ordinary focus handler.
    remote = core("update", {
        "id": note_id, "expected_revision": saved["revision"],
        "mutation_key": "notes_acceptance_" + uuid.uuid4().hex,
        "data": {"body": original},
    })["record"]
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(content).to_have_text(original)
    expect(phase).to_have_attribute("data-save-phase", "clean")
    choose_document_mode(page,"live")
    expect(content.locator(".cm-atomic-strong")).to_be_attached()
    choose_document_mode(page,"reading")
    expect(notes.locator("article strong")).to_be_visible()
    assert core("get", {"id": note_id})["record"]["revision"] == remote["revision"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    print("PASS Atomic document modes, exact retry, detached draft, remote refresh", flush=True)
    remote = verify_knowledge_features(page, remote, core)
    return verify_extended_knowledge(page, remote, core)


def verify_knowledge_features(page, record, core):
    notes = page.locator("[data-notes-workspace]")
    target_args = {
        "kind": "JournalEntry", "title": "Wiki target " + uuid.uuid4().hex[:8],
        "mutation_key": "wiki_target_" + uuid.uuid4().hex,
        "data": {"date": record["data"]["date"], "body": "Target document"},
    }
    for key in ("area_id", "project_id"):
        if record.get(key):
            target_args[key] = record[key]
    for key in ("subject_id", "task_id"):
        if record["data"].get(key):
            target_args["data"][key] = record["data"][key]
    target = core("create", target_args)["record"]
    target = core("update", {
        "id": target["id"], "expected_revision": target["revision"],
        "mutation_key": "wiki_rename_" + uuid.uuid4().hex,
        "title": target["title"] + " renamed",
    })["record"]
    canary = "note-image-canary-" + uuid.uuid4().hex
    source = (
        "Formula $x^2 + y^2 = z^2$.\n\n"
        "$$\n\\frac{1}{2}\n$$\n\n"
        "| Key | Value |\n| --- | --- |\n| one | two |\n"
        "| image | ![sample](/" + canary + ") |\n\n"
        "[[" + target["id"] + "|Open linked note]]\n\n"
        "`$x^2$` stays code.\n\n"
        "![remote](https://example.invalid/" + canary + ")\n\n"
        "> Before the meeting\n\n"
        "- [ ] Read the chapter\n- [x] Add questions\n  - [ ] Follow up\n\n"
        "- [X] Save the draft\n\n"
        '<input type="checkbox" checked>\n\n'
        "End."
    )
    requests = []
    def observe(request):
        if canary in request.url:
            requests.append(request.url)
    page.on("request", observe)
    try:
        changed = core("update", {
            "id": record["id"], "expected_revision": record["revision"],
            "mutation_key": "knowledge_features_" + uuid.uuid4().hex,
            "data": {"body": source},
        })["record"]
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        article = notes.locator("article")
        expect(article.locator("math")).to_have_count(2)
        expect(article.locator("mfrac")).to_be_visible()
        expect(article.locator("table")).to_be_visible()
        expect(article.locator("code")).to_have_text("$x^2$")
        expect(article.locator("img, script, iframe, input")).to_have_count(0)
        expect(article.locator(".note-task")).to_have_text(["Not done", "Done", "Not done", "Done"])
        expect(article.locator(".note-task-checked")).to_have_count(2)
        expect(article.locator("blockquote")).to_have_css("border-left-width", "3px")
        for marker in article.locator(".note-task").all():
            expect(marker).to_be_visible()
            assert marker.evaluate("el => getComputedStyle(el.closest('li')).listStyleType") == "none"
        expect(article.locator("a", has_text="Open linked note")).to_be_visible()
        choose_document_mode(page,"live")
        expect(notes.locator(".cm-atomic-table table")).to_be_visible()
        for label, checked in [
            ("Read the chapter", False), ("Add questions", True),
            ("Follow up", False), ("Save the draft", True),
        ]:
            item = notes.get_by_role("checkbox", name=label, exact=True)
            expect(item).to_be_checked(checked=checked)
        item = notes.get_by_role("checkbox", name="Follow up", exact=True)
        for expected in [True, False]:
            item.press("Space")
            expect(item).to_be_checked(checked=expected)
            expect(item).to_be_focused()
        expect(notes.locator(".lifeos-formula-widget math").last).to_be_visible()
        expect(notes.locator(".cm-editor img[src], .cm-editor img[srcset]")).to_have_count(0)
        cell = notes.locator(".cm-atomic-table tbody tr").first.locator(".cm-atomic-table-cell-source").last
        cell.click()
        cell.press("End")
        page.keyboard.insert_text(" edited")
        expect(notes.get_by_role("status", name="Document save status", exact=True)).to_have_attribute("data-save-phase", "clean")
        saved = core("get", {"id": record["id"]})["record"]
        assert "two edited" in saved["data"]["body"], saved["data"]["body"]
        assert canary in saved["data"]["body"], "table source lost image markup"
        assert not requests, requests
        choose_document_mode(page,"reading")
        expect(article.locator("table")).to_contain_text("two edited")
        # A document can close while lookup is still in flight. Its answer must not take
        # the user out of the explorer or select the linked note in the background.
        pending = []
        lookup = "**/api/lifeos/v1/note_stat"
        page.route(lookup, lambda route: pending.append(route), times=1)
        with page.expect_request(lookup):
            article.locator("a", has_text="Open linked note").click()
        back_to_notes(page)
        expect(note_entry(notes, record["id"], record["title"])).to_be_visible()
        with page.expect_response(lookup) as response:
            pending[0].continue_()
        assert response.value.json()["id"] == target["id"]
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        expect(notes.locator("[data-document-mode]")).to_have_count(0)
        note_entry(notes, record["id"], record["title"]).click()
        choose_document_mode(page, "reading")
        article.locator("a", has_text="Open linked note").click()
        expect(notes.get_by_role("heading", name=target["title"], exact=True)).to_be_visible()
        back_to_notes(page)
        note_entry(notes,record["id"],record["title"]).click()
        choose_document_mode(page,"reading")
        restored = core("update", {
            "id": record["id"], "expected_revision": saved["revision"],
            "mutation_key": "knowledge_restore_" + uuid.uuid4().hex,
            "data": {"body": record["data"]["body"]},
        })["record"]
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(article).not_to_contain_text("Open linked note")
        expect(article.locator("strong")).to_be_visible()
        assert not requests, requests
        print("PASS KaTeX, editable Atomic tables, stable wiki links, no image requests", flush=True)
        return restored
    finally:
        page.remove_listener("request", observe)
        core("archive", {
            "id": target["id"], "expected_revision": target["revision"],
            "mutation_key": "wiki_cleanup_" + uuid.uuid4().hex,
        })


def verify_extended_knowledge(page, record, core):
    route = page.url
    notes = page.locator("[data-notes-workspace]")
    target = core("create", {
        "kind": "JournalEntry",
        "title": "Cross-space diary " + uuid.uuid4().hex[:8],
        "mutation_key": "cross_space_" + uuid.uuid4().hex,
        "data": {"date": record["data"]["date"], "body": "Diary content"},
    })["record"]
    source = (
        "[[" + target["id"] + "|Cross-space target]]\n\n"
        "~~~mermaid\nflowchart LR\n A[Start] --> B[End]\n~~~\n"
    )
    try:
        changed = core("update", {
            "id": record["id"], "expected_revision": record["revision"],
            "mutation_key": "extended_notes_" + uuid.uuid4().hex,
            "data": {"body": source},
        })["record"]
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(notes.locator("article a", has_text="Cross-space target")).to_be_visible()
        diagrams = notes.get_by_role("region", name="Mermaid diagrams")
        diagrams.get_by_text("Mermaid diagram 1", exact=True).click()
        diagrams.get_by_role("button", name="Render diagram", exact=True).click()
        iframe = diagrams.locator("iframe")
        expect(iframe).to_have_attribute("sandbox", "allow-scripts")
        expect(iframe).to_have_attribute("data-diagram-result", "ready", timeout=25000)
        child = diagrams.frame_locator("iframe")
        expect(child.locator("#diagram svg")).to_be_visible()
        assert child.locator("html").evaluate("""() => {
            try { void parent.document; return false; }
            catch { return self.origin === 'null'; }
        }""")
        assert child.locator("#diagram script,#diagram foreignObject,#diagram image,#diagram a").count() == 0
        with page.expect_download() as downloaded:
            document_option(page,"Export Markdown")
        assert downloaded.value.suggested_filename.endswith(".md")
        assert downloaded.value.path().read_bytes() == source.encode("utf-8")
        notes.locator("article a", has_text="Cross-space target").click()
        expect(notes.get_by_role("heading", name=target["title"], exact=True)).to_be_visible()
        assert page.url.endswith("#note:" + target["id"])
        expect(notes).to_have_attribute("data-note-space","journal")
        page.reload()
        expect(notes.get_by_role("heading", name=target["title"], exact=True)).to_be_visible()
        expect(notes).to_have_attribute("data-note-space","journal")
        expect(notes.locator("[data-note-backlinks]")).to_have_count(0)
        document_option(page,"Backlinks")
        backlinks=notes.get_by_role("dialog",name="Backlinks",exact=True)
        expect(backlinks).to_be_visible()
        backlinks.locator("[data-note-backlinks]").get_by_role("button",name=record["title"],exact=True).click()
        expect(backlinks).to_have_count(0)
        expect(notes.get_by_role("heading", name=record["title"], exact=True)).to_be_visible()
        assert page.url.endswith("#note:" + record["id"])
        expect(notes).to_have_attribute("data-note-space",route.split("#")[-1])
        restored = core("update", {
            "id": record["id"], "expected_revision": changed["revision"],
            "mutation_key": "extended_restore_" + uuid.uuid4().hex,
            "data": {"body": record["data"]["body"]},
        })["record"]
        page.goto(route)
        note_entry(notes,record["id"],record["title"]).click()
        choose_document_mode(page,"reading")
        expect(notes.locator("article strong")).to_be_visible()
        print("PASS Mermaid opaque frame, exact Markdown export, cross-space route and backlinks", flush=True)
        return restored
    finally:
        core("archive", {
            "id": target["id"], "expected_revision": target["revision"],
            "mutation_key": "cross_cleanup_" + uuid.uuid4().hex,
        })


def verify_notes_header(notes):
    header=notes.locator('header')
    expect(header.get_by_role("heading", level=1)).to_be_visible()
    assert header.evaluate("""el => {
        const bar=el.getBoundingClientRect();
        const title=el.querySelector('h1').getBoundingClientRect();
        const glass=getComputedStyle(el,'::before');
        const label=el.querySelector('h1').closest('.glass-caption');
        return Math.abs(title.left+title.right-bar.left-bar.right)<2 &&
            label && getComputedStyle(label).boxShadow !== 'none' &&
            (glass.backdropFilter||glass.webkitBackdropFilter||'').includes('blur(') &&
            (glass.maskImage||glass.webkitMaskImage||'').includes('gradient') &&
            [...el.querySelectorAll('button, select')].every(button=>{
                const r=button.getBoundingClientRect();
                return !r.width || r.right<=title.left+1 || r.left>=title.right-1;
            });
    }"""), "The centered Notes title must clear the controls on both sides"


def verify_journal_document(page, core):
    """The diary uses the same full document editor, with its own date and scope."""
    title = "Diary editor " + uuid.uuid4().hex[:8]
    journal = page.locator(".journal-list")
    verify_notes_header(journal)
    expect(journal.get_by_role("heading", name="Notes", level=1, exact=True)).to_be_visible()
    journal.get_by_role("button", name="New note", exact=True).click()
    form = journal.get_by_role("form", name="New document", exact=True)
    form.get_by_label("Title", exact=True).fill(title)
    form.get_by_label("Date", exact=True).fill("2026-12-10")
    form.get_by_label("Folder", exact=True).fill("Diary/December")
    form.get_by_label("Tags", exact=True).fill("diarytest")
    form.get_by_role("button", name="Create note", exact=True).click()
    notes = page.locator("[data-notes-workspace]")
    expect(notes.get_by_role("heading", name=title, exact=True)).to_be_visible()
    expect_document_mode(page,"live")
    note_id = page.url.split("#note:")[-1]
    created = core("get", {"id": note_id})["record"]
    try:
        assert created["data"]["date"] == "2026-12-10"
        assert not created.get("project_id") and not created.get("area_id")
        assert not created["data"].get("subject_id") and not created["data"].get("task_id")
        assert created["data"]["folder"] == "Diary/December"
        choose_document_mode(page,"source")
        content = notes.locator(".cm-content")
        content.click()
        page.keyboard.insert_text("**Diary**")
        expect(notes.get_by_role("status", name="Document save status", exact=True)).to_have_attribute("data-save-phase", "clean")
        back_to_notes(page)
        expect(journal).to_be_visible()
        note_entry(journal,note_id,title).click()
        expect(notes.get_by_role("heading", name=title, exact=True)).to_be_visible()
        page.reload()
        expect(notes).to_have_attribute("data-note-space","journal")
        choose_document_mode(page,"reading")
        expect(notes.locator("article strong")).to_have_text("Diary")
        saved = core("get", {"id": note_id})["record"]
        assert saved["data"]["body"] == "**Diary**"
        document_option(page,"Edit note")
        metadata = page.get_by_role("dialog", name="Edit note", exact=True)
        expect(metadata.get_by_label("Body", exact=True)).to_have_count(0)
        expect(metadata.get_by_label("Title", exact=True)).to_have_value(title)
        metadata.get_by_role("button", name="Cancel", exact=True).click()
        expect(notes.locator("article strong")).to_have_text("Diary")
        verify_inline_title(page,core,note_id,title)
        verify_clean_document(page,core,note_id,title)
        back_to_notes(page)
        expect(journal).to_be_visible()
        verify_folder_explorer(page,core,note_id,title)
        verify_duplicate_note_identity(page,core,note_id,title)
        # Search result and recent result must both open the actual document,
        # not the old metadata composer.
        page.get_by_role("button", name="Search workspace", exact=True).click()
        palette = page.get_by_role("dialog", name="Command palette", exact=True)
        palette.get_by_role("textbox", name="Search all records", exact=True).fill(title)
        palette.locator(".command-result").filter(has_text=title).click()
        expect(notes.get_by_role("heading", name=title, exact=True)).to_be_visible()
        assert page.url.endswith("#note:" + note_id)
        expect_document_mode(page,"live")
        back_to_notes(page)
        expect(journal).to_be_visible()
        page.get_by_role("button", name="Search workspace", exact=True).click()
        palette.locator(".command-result").filter(has_text=title).click()
        expect(notes.get_by_role("heading", name=title, exact=True)).to_be_visible()
        assert page.url.endswith("#note:" + note_id)
        back_to_notes(page)
        expect(journal).to_be_visible()
        # The standalone search page uses the same canonical route.
        page.goto(page.url.split("#")[0] + "#search")
        page.get_by_role("textbox", name="Search all records", exact=True).fill(title)
        page.locator(".workspace-search-result").filter(has_text=title).click()
        expect(notes.get_by_role("heading", name=title, exact=True)).to_be_visible()
        assert page.url.endswith("#note:" + note_id)
        back_to_notes(page)
        expect(journal).to_be_visible()
    finally:
        latest = core("get", {"id": note_id})["record"]
        core("archive", {"id": note_id, "expected_revision": latest["revision"],
                         "mutation_key": "diary_cleanup_" + uuid.uuid4().hex})
    print("PASS diary creation, date, standalone Markdown editing and reload", flush=True)
    verify_context_exit(page, core)


def verify_context_exit(page, core):
    base=page.url.split("#")[0]+"#"
    notes=page.locator("[data-notes-workspace]")
    project=next(row for row in core("list",{"kind":"Project","full":True,"limit":50})["items"]
                 if row["title"]=="Synthetic project")
    area=core("get",{"id":project["area_id"]})["record"]
    subject_note=next(row for row in core("list",{"kind":"JournalEntry","query":"Synthetic study note","full":True,"limit":50})["items"]
                      if row["title"]=="Synthetic study note")
    subject=core("get",{"id":subject_note["data"]["subject_id"]})["record"]
    for owner,kind,selector in ((project,"project",".project-view"),
                                (area,"area",".area-detail"),
                                (subject,"subject",".subject-view")):
        scope="notes:"+kind+":"+owner["id"]
        page.goto(base+scope)
        expect(notes).to_have_attribute("data-note-space",scope)
        expect(notes.locator("header h1")).to_have_text(owner["title"])
        expect(notes.locator("header h1")).to_be_visible()
        notes.get_by_role("button",name="Exit notes",exact=True).click()
        expect(page.locator(selector)).to_be_visible()
        assert page.url.endswith("#"+kind+":"+owner["id"])
        expect(page.locator(".app-shell")).not_to_have_class("app-shell is-notes-workspace")
    page.goto(base+"inbox")
    task=next(row for row in core("list",{"kind":"Task","full":True,"limit":50})["items"]
              if row["title"]=="Synthetic root task")
    page.locator('.task-row[data-task-id="'+task["id"]+'"]').get_by_role(
        "button",name=task["title"],exact=True).click()
    inspector=page.get_by_role("dialog",name="Edit task",exact=True)
    expect(inspector.get_by_role("button",name="Edit task name",exact=True)).to_have_text(task["title"])
    native=inspector.get_by_role("combobox",name="Task actions",exact=True)
    if native.count():
        native.select_option(label="Notes")
    else:
        inspector.get_by_role("button",name="Task actions",exact=True).click()
        inspector.get_by_role("group",name="Task actions",exact=True).get_by_role(
            "button",name="Notes",exact=True).click()
    expect(notes).to_have_attribute("data-note-space","notes:task:"+task["id"])
    expect(inspector).to_have_count(0)
    notes.get_by_role("button",name="Exit notes",exact=True).click()
    expect(inspector.get_by_role("button",name="Edit task name",exact=True)).to_have_text(task["title"])
    assert page.url.endswith("#inbox")
    inspector.get_by_role("button",name="Close task",exact=True).click()
    expect(inspector).to_have_count(0)
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")
    print("PASS notes exit returns to area, project, subject and original task inspector",flush=True)


def verify_inline_title(page,core,note_id,title):
    notes=page.locator("[data-notes-workspace]")
    phase=notes.get_by_role("status",name="Document save status",exact=True)
    renamed=title+" renamed"
    before=core("get",{"id":note_id})["record"]
    notes.get_by_role("button",name=title+" · Rename note",exact=True).click()
    field=notes.get_by_role("textbox",name="Note title",exact=True)
    expect(field).to_be_focused()
    field.fill(renamed)
    field.press("Enter")
    expect(notes.get_by_role("heading",name=renamed,level=2,exact=True)).to_be_visible()
    expect(phase).to_have_attribute("data-save-phase","clean")
    saved=core("get",{"id":note_id})["record"]
    assert saved["title"]==renamed and saved["data"]["body"]==before["data"]["body"]
    assert saved["revision"]==before["revision"]+1
    page.reload()
    expect(notes.get_by_role("heading",name=renamed,level=2,exact=True)).to_be_visible()
    notes.get_by_role("button",name=renamed+" · Rename note",exact=True).click()
    field.fill(title)
    field.press("Enter")
    expect(phase).to_have_attribute("data-save-phase","clean")
    assert core("get",{"id":note_id})["record"]["title"]==title
    print("PASS inline title, shared revision queue and exact body preservation",flush=True)


def explorer_option(page, row, menu, action):
    expect(row).to_have_count(1)
    native=row.get_by_role("combobox",name=menu,exact=True)
    if native.count():
        expect(native).to_be_enabled()
        native.select_option(label=action)
    else:
        trigger=row.get_by_role("button",name=menu,exact=True)
        expect(trigger).to_be_enabled()
        trigger.click()
        panel=page.get_by_role("group",name=menu,exact=True)
        choice=panel.get_by_role("button",name=action,exact=True)
        expect(choice).to_be_enabled()
        choice.click()
        expect(panel).to_have_count(0)


def choose_destination(form, path):
    destination=form.get_by_role("combobox",name="Destination",exact=True)
    expect(destination).to_be_visible()
    expect(destination).to_be_in_viewport()
    # Both role and explicit label must identify the same field regardless
    # of the number, order or names of available destinations.
    expect(destination.and_(form.get_by_label("Destination",exact=True))).to_have_count(1)
    expect(destination).to_be_enabled()
    destination.select_option(value=path)
    expect(destination).to_have_value(path)


def verify_folder_privacy(page,notes,path,note_id,title):
    secret=uuid.uuid4().hex
    form=notes.get_by_role("form",name="Folder privacy",exact=True)
    entry=note_entry(notes,note_id,title)
    def change(action):
        explorer_option(page,folder_row(notes,path),"Folder options: "+path,action)
        if action in ("Set password","Change password","Unlock folder"):
            password=form.get_by_label("Folder password",exact=True)
            password.fill(secret)
            expect(password).to_have_css("outline-style","none")
            expect(password).to_have_css("border-color","rgb(146, 146, 155)")
        if action in ("Set password","Change password"):
            form.get_by_label("Confirm password",exact=True).fill(secret)
        form.get_by_role("button",name=action,exact=True).click()
        expect(form).to_have_count(0)
        expect(folder_row(notes,path)).to_be_visible()
    with page.expect_popup() as popup:
        page.evaluate("window.open(location.href, '_blank'); void 0")
    other=popup.value
    try:
        mirror=other.locator("[data-notes-workspace]")
        expect(note_entry(mirror,note_id,title)).to_be_visible()
        palette=other.get_by_role("dialog",name="Command palette",exact=True)
        def search():
            other.get_by_role("button",name="Search workspace",exact=True).click()
            palette.get_by_role("textbox",name="Search all records",exact=True).fill(title)
        search()
        expect(palette.locator(".command-result").filter(has_text=title)).to_be_visible()
        change("Set password")
        expect(palette).to_have_count(0)
        expect(note_entry(mirror,note_id,title)).to_have_count(0)
        search()
        expect(palette.get_by_text("No matches.",exact=True)).to_be_visible()
    finally:
        other.close()
    expect(entry).to_have_count(0)
    protected = folder_row(notes, path).locator("[data-folder-open]")
    protected.press("ArrowRight")
    expect(protected).to_be_focused()
    expect(entry).to_have_count(0)
    expect(form).to_have_count(0)
    change("Unlock folder")
    expect(entry).to_be_visible()
    page.reload()
    expect(folder_row(notes,path)).to_be_visible()
    expect(entry).to_have_count(0)
    change("Unlock folder")
    expect(entry).to_be_visible()
    secret=uuid.uuid4().hex
    change("Change password")
    expect(entry).to_have_count(0)
    change("Unlock folder")
    expect(entry).to_be_visible()
    change("Lock folder")
    expect(entry).to_have_count(0)
    def delete():
        explorer_option(page,folder_row(notes,path),"Folder options: "+path,"Delete folder")
    deletion=notes.get_by_role("form",name="Delete folder",exact=True)
    delete()
    expect(deletion).to_have_count(0)
    form.get_by_label("Folder password",exact=True).fill(secret)
    form.get_by_role("button",name="Unlock folder",exact=True).click()
    expect(deletion).to_contain_text("1 note and 0 subfolders")
    deletion.get_by_role("button",name="Cancel",exact=True).click()
    expect(entry).to_be_visible()
    delete()
    deletion.get_by_role("button",name="Delete folder",exact=True).click()
    expect(folder_row(notes,path)).to_have_count(0)
    expect(notes.get_by_text("Protected folders in Archive",exact=True)).to_have_count(0)
    page.reload()
    expect(folder_row(notes,path)).to_have_count(0)
    notes.get_by_role("button",name="Explorer filters",exact=True).click()
    explorer_option(page,notes,"Archive options","Unlock folder · "+path)
    form.get_by_label("Folder password",exact=True).fill(secret)
    form.get_by_role("button",name="Unlock folder",exact=True).click()
    expect(form).to_have_count(0)
    explorer_option(page,notes,"Archive options","Open Archive")
    for name in (path,title):
        restore=page.locator(".archive-page").get_by_role("button",name="Restore "+name,exact=True)
        restore.click()
        page.once("dialog",lambda dialog:dialog.accept())
        page.get_by_role("dialog").get_by_role("button",name="Restore",exact=True).click()
        expect(restore).to_have_count(0)
    page.goto(page.url.split("#")[0]+"#journal")
    expect(entry).to_be_visible()
    page.reload()
    expect(folder_row(notes,path)).to_be_visible()
    expect(entry).to_have_count(0)
    change("Unlock folder")
    expect(entry).to_be_visible()
    change("Remove password")
    page.reload()
    expect(entry).to_be_visible()
    # The metadata editor survives navigation, so invalidating the list alone
    # must not leave the old title or unsaved fields visible in another tab.
    with page.expect_popup() as popup:
        page.evaluate("window.open(location.href, '_blank'); void 0")
    peer=popup.value
    try:
        note_entry(peer.locator("[data-notes-workspace]"),note_id,title).click()
        expect(peer.get_by_role("heading",name=title,exact=True)).to_be_visible()
        document_option(peer,"Edit note")
        editor=peer.get_by_role("dialog",name="Edit note",exact=True)
        edit_title=editor.get_by_label("Title",exact=True)
        edit_title.fill(title+" unsaved")
        # A failed refresh must not resurrect the last readable document.
        peer.route("**/api/lifeos/v1/get",lambda route:route.abort())
        change("Set password")
        expect(editor).to_have_count(0)
        expect(peer.get_by_role("button",name="Try again",exact=True)).to_be_visible()
        expect(peer.get_by_role("heading",name=title,exact=True)).to_have_count(0)
        peer.unroute("**/api/lifeos/v1/get")
        expect(peer.get_by_text("Editing paused. Unlock the folder to continue.",exact=True)).to_be_visible()
        change("Unlock folder")
        expect(entry).to_be_visible()
        expect(editor).to_have_count(0)
        change("Remove password")
        expect(edit_title).to_have_value(title+" unsaved")
    finally:
        peer.close()
    with page.expect_popup() as popup:
        page.evaluate("window.open(location.href, '_blank'); void 0")
    creator=popup.value
    try:
        draft_title="Pending-"+uuid.uuid4().hex[:8]
        creator.route("**/api/lifeos/v1/create",lambda route:route.abort())
        drawer=creator.locator("[data-notes-workspace]")
        explorer_option(creator,folder_row(drawer,path),"Folder options: "+path,"New note")
        draft=drawer.get_by_role("form",name="New document",exact=True)
        draft.get_by_label("Title",exact=True).fill(draft_title)
        draft.get_by_role("button",name="Create note",exact=True).click()
        expect(draft.get_by_role("button",name="Retry request",exact=True)).to_be_visible()
        change("Set password")
        expect(draft).to_have_count(0)
        expect(drawer.get_by_text("Unlock "+path+" to resume note creation.",exact=True)).to_be_visible()
        assert not creator.evaluate("title=>JSON.stringify(sessionStorage).includes(title)",draft_title)
        folder_row(drawer,path).get_by_role("button",name=path,exact=True).click()
        unlock=drawer.get_by_role("form",name="Folder privacy",exact=True)
        unlock.get_by_label("Folder password",exact=True).fill(secret)
        unlock.get_by_role("button",name="Unlock folder",exact=True).click()
        expect(draft.get_by_label("Title",exact=True)).to_have_value(draft_title)
        assert not creator.evaluate("title=>JSON.stringify(sessionStorage).includes(title)",draft_title)
    finally:
        creator.close()
    change("Unlock folder")
    change("Remove password")
    expect(entry).to_be_visible()
    print("PASS folder protection, password change, tab isolation, archive, restore and removal",flush=True)


def verify_folder_explorer(page,core,note_id,title):
    notes=page.locator("[data-notes-workspace]")
    name="Folder-"+uuid.uuid4().hex[:8]
    renamed=name+"-renamed"
    notes.get_by_role("button",name="New folder",exact=True).click()
    form=notes.get_by_role("form",name="Folder change",exact=True)
    form.get_by_label("Folder name",exact=True).fill(name)
    pending=[]
    def check_progress(route):
        try:
            expect(notes.locator("header .ui-spinner[aria-label='Saving folder change']")).to_be_visible()
            expect(page.locator("[data-folder-phase=saving]")).to_have_count(0)
            pending.append(True)
        finally:
            route.continue_()
    page.route("**/api/lifeos/v1/create",check_progress,times=1)
    with page.expect_response("**/api/lifeos/v1/create"):
        form.get_by_role("button",name="Apply",exact=True).click()
    assert pending
    folder=notes.get_by_role("button",name=name,exact=True)
    expect(folder).to_be_visible()
    page.reload()
    expect(folder).to_be_visible()
    explorer_option(page,folder_row(notes,name),"Folder options: "+name,"Rename folder")
    form.get_by_label("Folder name",exact=True).fill(renamed)
    form.get_by_role("button",name="Apply",exact=True).click()
    expect(notes.get_by_role("button",name=renamed,exact=True)).to_be_visible()
    expect(folder).to_have_count(0)
    before=core("get",{"id":note_id})["record"]
    # Reparent with the actual mouse sensor and drop back onto the root.
    if not page.evaluate("matchMedia('(pointer:coarse)').matches"):
        entry=note_entry(notes,note_id,title)
        branch=notes.locator('[data-folder-path="'+renamed+'"]')
        entry.hover()
        page.mouse.down()
        drop=folder_row(notes,renamed).bounding_box()
        page.mouse.move(drop["x"]+60,drop["y"]+20,steps=14)
        expect(folder_row(notes,renamed)).to_have_attribute("data-drop-active","true")
        page.mouse.up()
        expect(note_entry(branch,note_id,title)).to_be_visible()
        assert core("get",{"id":note_id})["record"]["revision"]==before["revision"]+1
        entry.hover()
        page.mouse.down()
        origin=entry.bounding_box()
        page.mouse.move(origin['x']+8,origin['y']+12,steps=6)
        root=notes.get_by_text("Move to top level",exact=True)
        expect(root).to_be_visible()
        drop=root.bounding_box()
        page.mouse.move(drop["x"]+40,drop["y"]+20,steps=10)
        page.mouse.up()
        expect(note_entry(branch,note_id,title)).to_have_count(0)
        restored=core("get",{"id":note_id})["record"]
        assert not restored["data"].get("folder") and restored["data"]["body"]==before["data"]["body"]
        assert restored["revision"]==before["revision"]+2
        before=restored
    else:
        from task_touch_gesture import long_press_drag
        branch=notes.locator('[data-folder-path="'+renamed+'"]')
        entry=note_entry(notes,note_id,title)
        overlay=notes.get_by_text("Move to top level",exact=True)
        long_press_drag(page,entry,folder_row(notes,renamed),overlay,page.context.browser.browser_type.name)
        expect(note_entry(branch,note_id,title)).to_be_visible()
        moved=core("get",{"id":note_id})["record"]
        assert moved["revision"]==before["revision"]+1 and moved["data"]["folder"]==renamed
        assert moved["data"]["body"]==before["data"]["body"]
        explorer_option(page,note_row(notes,note_id),"Note options: "+title,"Move note")
        choose_destination(form,"")
        form.get_by_role("button",name="Apply",exact=True).click()
        expect(note_entry(branch,note_id,title)).to_have_count(0)
        before=core("get",{"id":note_id})["record"]
        assert before["revision"]==moved["revision"]+1 and not before["data"].get("folder")
        print("PASS touch drag into a folder, revision and body preserved",flush=True)
    explorer_option(page,note_row(notes,note_id),"Note options: "+title,"Move note")
    choose_destination(form,renamed)
    form.get_by_role("button",name="Apply",exact=True).click()
    branch=notes.locator('[data-folder-path="'+renamed+'"]')
    expect(note_entry(branch,note_id,title)).to_be_visible()
    saved=core("get",{"id":note_id})["record"]
    assert saved["data"]["folder"]==renamed and saved["data"]["body"]==before["data"]["body"]
    assert saved["revision"]==before["revision"]+1
    collapse = notes.get_by_role("button",name="Collapse "+renamed,exact=True)
    chevron = collapse.locator("svg").element_handle()
    collapse.click()
    expect(note_entry(notes,note_id,title)).to_have_count(0)
    expand = notes.get_by_role("button",name="Expand "+renamed,exact=True)
    assert expand.locator("svg").evaluate("(el,previous)=>el===previous", chevron)
    expand.click()
    expect(collapse).to_have_attribute("aria-expanded", "true")
    chevron.dispose()
    expect(note_entry(notes,note_id,title)).to_be_visible()
    folder = folder_row(notes, renamed).locator("[data-folder-open]")
    folder.press("ArrowLeft")
    expect(note_entry(notes, note_id, title)).to_have_count(0)
    page.keyboard.press("ArrowRight")
    expect(note_entry(notes, note_id, title)).to_be_visible()
    page.keyboard.press("ArrowRight")
    expect(note_entry(notes, note_id, title)).to_be_focused()
    page.keyboard.press("ArrowLeft")
    expect(folder).to_be_focused()
    verify_explorer_controls(page,notes,note_id,title,renamed)
    verify_folder_privacy(page,notes,renamed,note_id,title)
    # Rename an occupied folder; the child and marker must move together.
    occupied=renamed+"-occupied"
    explorer_option(page,folder_row(notes,renamed),"Folder options: "+renamed,"Rename folder")
    form.get_by_label("Folder name",exact=True).fill(occupied)
    form.get_by_role("button",name="Apply",exact=True).click()
    branch=notes.locator('[data-folder-path="'+occupied+'"]')
    expect(note_entry(branch,note_id,title)).to_be_visible()
    assert core("get",{"id":note_id})["record"]["data"]["folder"]==occupied
    expect(notes.get_by_role("button",name=renamed,exact=True)).to_have_count(0)
    renamed=occupied
    page.reload()
    expect(note_entry(branch,note_id,title)).to_be_visible()
    explorer_option(page,note_row(notes,note_id),"Note options: "+title,"Move note")
    choose_destination(form,"")
    form.get_by_role("button",name="Apply",exact=True).click()
    expect(note_entry(branch,note_id,title)).to_have_count(0)
    assert core("get",{"id":note_id})["record"]["data"]["folder"] is None
    explorer_option(page,folder_row(notes,renamed),"Folder options: "+renamed,"Delete folder")
    deletion=notes.get_by_role("form",name="Delete folder",exact=True)
    expect(deletion).to_contain_text("0 notes and 0 subfolders")
    deletion.get_by_role("button",name="Delete folder",exact=True).click()
    expect(notes.get_by_role("button",name=renamed,exact=True)).to_have_count(0)
    page.reload()
    expect(notes.get_by_role("button",name=renamed,exact=True)).to_have_count(0)
    expect(note_entry(notes,note_id,title)).to_be_visible()
    print("PASS persistent empty folders, rename, move, collapse and archive",flush=True)


def verify_duplicate_note_identity(page,core,note_id,title):
    notes=page.locator("[data-notes-workspace]")
    original=core("get",{"id":note_id})["record"]
    same_name=core("create",{
        "kind":"JournalEntry","title":title,
        "mutation_key":"same_title_"+uuid.uuid4().hex,
        "data":{"date":"2026-12-10","body":"Distinct same-name document",
                "folder":"Identity/"+uuid.uuid4().hex[:8]},
    })["record"]
    other_id=same_name["id"]
    try:
        page.reload()
        expect(note_row(notes,note_id)).to_have_count(1)
        expect(note_row(notes,other_id)).to_have_count(1)
        expect(notes.locator("[data-note-open]").and_(
            notes.get_by_role("button",name=title,exact=True)
        )).to_have_count(2)
        original_button = note_entry(notes, note_id, title)
        second_button = note_entry(notes, other_id, title)
        stamp = original_button.locator("time")
        expect(stamp).to_have_attribute("datetime", original["data"]["date"])
        date = stamp.inner_text()
        expect(original_button).to_have_accessible_description(date)
        expect(second_button).to_have_accessible_description(date + " · " + same_name["data"]["folder"])
        # Identical human-readable names must not choose the wrong menu.
        explorer_option(page,note_row(notes,other_id),"Note options: "+title,"Move note")
        form=notes.get_by_role("form",name="Folder change",exact=True)
        choose_destination(form,"")
        form.get_by_role("button",name="Apply",exact=True).click()
        # The old implicit folder vanishes only when the exact move is confirmed.
        expect(notes.locator('[data-folder-path="'+same_name["data"]["folder"]+'"]')).to_have_count(0)
        expect(second_button).to_be_visible()
        expect(second_button).to_have_accessible_description(date)
        saved=core("get",{"id":other_id})["record"]
        assert saved["data"]["folder"] is None
        assert saved["data"]["body"]==same_name["data"]["body"]
        assert saved["revision"]==same_name["revision"]+1
        assert core("get",{"id":note_id})["record"]==original
        for record in (saved,original):
            note_entry(notes,record["id"],title).click()
            expect(notes.get_by_role("heading",name=title,exact=True)).to_be_visible()
            assert page.url.endswith("#note:"+record["id"])
            choose_document_mode(page,"reading")
            expect(notes.locator("article")).to_contain_text(
                "Distinct same-name document" if record["id"]==other_id else "Diary")
            back_to_notes(page)
            expect(note_entry(notes,record["id"],title)).to_be_visible()
        page.once("dialog",lambda dialog:dialog.dismiss())
        explorer_option(page,note_row(notes,other_id),"Note options: "+title,"Delete note")
        expect(note_entry(notes,other_id,title)).to_be_visible()
        note_entry(notes,other_id,title).click()
        page.once("dialog",lambda dialog:dialog.accept())
        with page.expect_response("**/api/lifeos/v1/archive") as pending:
            document_option(page,"Delete note")
        response=pending.value
        assert response.ok and response.request.post_data_json["id"]==other_id
        receipt=response.json()["record"]
        assert receipt["id"]==other_id and receipt["revision"]==saved["revision"]+1
        expect(note_entry(notes,note_id,title)).to_be_visible()
        expect(note_row(notes,other_id)).to_have_count(0)
        removed=core("get",{"id":other_id})["record"]
        assert removed==receipt
        assert removed["archived_at"] and removed["data"]["body"]==saved["data"]["body"]
        assert core("get",{"id":note_id})["record"]==original
        print("PASS cancel from list and delete only the opened same-title note",flush=True)
    finally:
        latest=core("get",{"id":other_id})["record"]
        if not latest["archived_at"]:
            core("archive",{"id":other_id,"expected_revision":latest["revision"],
                            "mutation_key":"same_title_cleanup_"+uuid.uuid4().hex})
    page.reload()
    expect(note_row(notes,other_id)).to_have_count(0)
    expect(note_entry(notes,note_id,title)).to_be_visible()
    print("PASS duplicate note titles retain independent identity, menus and body",flush=True)


def verify_clean_document(page,core,note_id,note_title):
    from editing_viewport_acceptance import verify_note_keyboard_geometry
    notes=page.locator("[data-notes-workspace]")
    content=notes.locator(".cm-content")
    phase=notes.get_by_role("status",name="Document save status",exact=True)
    tools=notes.get_by_role("toolbar",name="Markdown tools",exact=True)
    editor=content.element_handle()
    title=notes.get_by_role("button",name=note_title+" · Rename note",exact=True)
    def aligned(body):
        expect(body).to_be_visible()
        # Wait for the applied editor mode and browser layout; measure actual
        # text ranges rather than assuming the outer boxes align.
        page.wait_for_function("""({title,body})=>{
          const left=node=>{const r=document.createRange();r.selectNodeContents(node);return r.getBoundingClientRect().left};
          return Math.abs(left(title)-left(body))<=2;
        }""",arg={"title":title.element_handle(),"body":body.element_handle()})
    choose_document_mode(page,"source")
    expect(notes.locator(".cm-editor")).to_have_attribute("data-editor-mode","source")
    expect(content).to_have_text("**Diary**")
    aligned(content.locator(".cm-line").first)
    expect(tools).to_have_count(0)
    expect(notes.locator("[data-note-backlinks], .file-links")).to_have_count(0)
    content.click()
    if page.evaluate("matchMedia('(max-width: 760px)').matches"):
        verify_note_keyboard_geometry(page,notes,content)
    content.press("Home")
    content.press("Shift+End")
    page.keyboard.insert_text("**Edited**")
    expect(content).to_have_text("**Edited**")
    expect(tools).to_have_count(0)
    content.press("Control+z")
    expect(content).to_have_text("**Diary**")
    content.press("Control+Shift+z")
    expect(content).to_have_text("**Edited**")
    content.press("Control+z")
    expect(content).to_have_text("**Diary**")
    expect(phase).to_have_attribute("data-save-phase","clean")
    assert core("get",{"id":note_id})["record"]["data"]["body"]=="**Diary**"
    document_option(page,"Backlinks")
    panel=notes.get_by_role("dialog",name="Backlinks",exact=True)
    expect(panel).to_be_visible()
    expect(panel.get_by_text("No backlinks in the loaded index.",exact=True)).to_be_visible()
    panel.get_by_role("button",name="Close note panel",exact=True).click()
    expect(panel).to_have_count(0)
    assert content.evaluate("(node, previous) => node === previous",editor)
    toggle=notes.get_by_role("button",name="Toggle file explorer",exact=True)
    expanded=toggle.get_attribute("aria-expanded")
    toggle.click()
    expect(tools).to_have_count(0)
    toggle.click()
    expect(toggle).to_have_attribute("aria-expanded",expanded)
    assert content.evaluate("(node, previous) => node === previous",editor)
    choose_document_mode(page,"reading")
    expect(notes.locator("article strong")).to_have_text("Diary")
    aligned(notes.locator("article strong"))
    verify_floating_chrome(page,notes,content)
    # Direct reading toggle must resume the prior editor mode, not silently
    # reset Source to Live Preview or reconstruct the CodeMirror document.
    notes.get_by_role("button",name="Resume editing",exact=True).click()
    expect_document_mode(page,"source")
    assert content.evaluate("(node, previous) => node === previous",editor)
    choose_document_mode(page,"reading")
    expect(tools).to_have_count(0)
    editor.dispose()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    print("PASS clean document, aligned title/body, on-demand panels and native Undo/Redo",flush=True)


def verify_explorer_controls(page,notes,note_id,title,path):
    explorer=notes.get_by_role("complementary",name="Documents")
    commands=explorer.get_by_role("group",name="File explorer commands")
    expect(commands).to_be_visible()
    expect(explorer.locator("footer")).to_have_text("")
    expect(explorer.locator("footer button")).to_have_count(4)
    tree=explorer.locator("[data-note-tree-scroll] > ul")
    expect(tree).to_be_visible()
    assert tree.evaluate("node=>getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)'")
    entry=note_entry(notes,note_id,title)
    timestamp=entry.locator("time")
    expect(timestamp).to_have_attribute("datetime","2026-12-10")
    assert timestamp.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    assert entry.evaluate("""row => {
        const name = row.querySelector('.browse-row-label [title]');
        const date = row.querySelector('time');
        const text = name.getBoundingClientRect(), stamp = date.getBoundingClientRect();
        const width = row.querySelector('.browse-row-label').clientWidth;
        const wrapped = stamp.top >= text.bottom - 1;
        return name.title === row.getAttribute('aria-label') &&
            row.scrollWidth <= row.clientWidth + 1 &&
            (wrapped ? (Math.abs(text.left - stamp.left) < 1 && text.width >= width - 1)
                     : (text.right <= stamp.left && name.scrollWidth <= name.clientWidth + 1));
    }"""), "A diary date must leave the title intact or wrap under it"
    parent=folder_row(notes,path).locator(".browse-row-label").bounding_box()
    assert entry.locator(".browse-row-label").bounding_box()["x"]>parent["x"]
    expect(explorer.get_by_label("Search notes",exact=True)).to_have_count(0)
    expect(explorer.get_by_label("Sort notes",exact=True)).to_have_count(0)
    commands.get_by_role("button",name="Collapse all folders",exact=True).click()
    expect(note_entry(notes,note_id,title)).to_have_count(0)
    commands.get_by_role("button",name="Expand all folders",exact=True).click()
    expect(note_entry(notes,note_id,title)).to_be_visible()
    filters=commands.get_by_role("button",name="Explorer filters",exact=True)
    filters.click()
    expect(filters).to_have_attribute("aria-expanded","true")
    explorer.get_by_label("Search notes",exact=True).fill(title)
    explorer.get_by_label("Sort notes",exact=True).select_option("name")
    expect(note_entry(notes,note_id,title)).to_be_visible()
    expect(commands.get_by_role("button",name="Collapse all folders",exact=True)).to_be_disabled()
    explorer.get_by_role("button",name="Clear filters",exact=True).click()
    filters.click()
    expect(explorer.get_by_label("Search notes",exact=True)).to_have_count(0)
    expect(note_entry(notes,note_id,title)).to_be_visible()
    # The file manager's controls remain outside the independently scrollable tree.
    assert commands.evaluate("(node)=>!node.closest('[data-note-tree-scroll]')")
    assert explorer.evaluate("(node)=>node.scrollWidth<=node.clientWidth+1")
    print("PASS compact Browse explorer, collapsible tree and on-demand filters",flush=True)


def verify_floating_chrome(page,notes,content):
    verify_notes_header(notes)
    toggle=notes.get_by_role("button",name="Toggle file explorer",exact=True)
    controls=notes.get_by_role("group",name="Document controls",exact=True)
    expect(controls).to_be_visible()
    expect(notes.get_by_role("button",name="Exit notes",exact=True)).to_be_in_viewport()
    expect(controls.get_by_role("button",name="Resume editing",exact=True)).to_be_visible()
    expect(notes.get_by_role("button",name="Source",exact=True)).to_have_count(0)
    expect(notes.get_by_role("button",name="Back to notes",exact=True)).to_have_count(0)
    assert controls.evaluate("""node=>{
      const r=node.getBoundingClientRect(), style=getComputedStyle(node);
      return r.width>=88 && r.width<=96 && r.height>=44 && r.height<=46 &&
        parseFloat(style.borderTopLeftRadius)>=22 &&
        node.scrollWidth<=node.clientWidth+2;
    }""")
    if not page.evaluate("matchMedia('(max-width:760px)').matches"):
        return
    expect(toggle).to_have_attribute("aria-expanded","false")
    reader=notes.locator('[aria-label="Document"]')
    original=reader.bounding_box()
    assert original
    editor=content.element_handle()
    viewport=page.viewport_size
    initial_motion="reduce" if page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches") else "no-preference"
    header=notes.locator('header[data-has-document="true"]')

    def assert_slide_policy(motion):
        # Check that the drawer also opts out of the slide locally.
        for surface in (reader,header):
            state=surface.evaluate("""node=>{
              const style=getComputedStyle(node);
              return {
                properties: style.transitionProperty.split(',').map(value=>value.trim()),
                durations: style.transitionDuration.split(',').map(value=>parseFloat(value)),
                active: node.getAnimations().filter(animation=>'transitionProperty' in animation).length
              };
            }""")
            if motion=="reduce":
                assert state["properties"]==["none"] and state["active"]==0, state
            else:
                assert state["properties"]==["transform"] and state["durations"][0]>0, state

    for width,motion in ((320,"reduce"),(viewport["width"],"no-preference")):
        page.set_viewport_size({"width":width,"height":viewport["height"]})
        page.emulate_media(reduced_motion=motion)
        page.wait_for_function("motion=>matchMedia('(prefers-reduced-motion: '+motion+')').matches",arg=motion)
        assert_slide_policy(motion)
        verify_notes_header(notes)
        original=reader.bounding_box()
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded","true")
        explorer=notes.get_by_role("complementary",name="Documents")
        expect(explorer).to_be_visible()
        expect(reader).to_have_attribute("inert","")
        expect(controls).not_to_be_visible()
        page.wait_for_function("""({reader,explorer,original})=>{
          const a=reader.getBoundingClientRect(), b=explorer.getBoundingClientRect();
          return Math.abs(a.left-b.right)<=2 && Math.abs(a.width-original.width)<=2;
        }""",arg={"reader":reader.element_handle(),"explorer":explorer.element_handle(),"original":original})
        assert content.evaluate("(node, previous) => node === previous",editor)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        assert toggle.evaluate("""node=>{
          const rect=node.getBoundingClientRect();
          return rect.width>=44 && rect.height>=44 && rect.left>=0 && rect.right<=innerWidth+1;
        }""")
        assert_slide_policy(motion)
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded","false")
        page.wait_for_function("""({reader,left})=>Math.abs(reader.getBoundingClientRect().left-left)<=2""",
                               arg={"reader":reader.element_handle(),"left":original["x"]})
        expect(controls).to_be_visible()
        assert_slide_policy(motion)
        def swipe(surface, start, delta):
            surface.evaluate("""(node, [x, dx]) => {
              for(const [type, t] of [['pointerdown',0],['pointermove',0.8],['pointerup',1]]) {
                node.dispatchEvent(new PointerEvent(type,{bubbles:true, pointerId:31,
                  pointerType:'touch', isPrimary:true, buttons:t===1?0:1,
                  clientX:x+t*dx,clientY:180+t*23}));
                if(type==='pointermove' && dx>0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                  const panel=document.querySelector('#notes-file-explorer');
                  const heading=panel.querySelector('[aria-label="Exit notes"]');
                  if(!heading?.offsetWidth || Math.abs(node.getBoundingClientRect().left-t*dx)>2)
                    throw Error('Expected the drawer heading and document to follow the swipe');
                }
              }
            }""",[start,delta])
        swipe(reader,42,150)
        expect(toggle).to_have_attribute("aria-expanded","true")
        swipe(explorer.locator("[data-folder-open]").first,190,-145)
        expect(toggle).to_have_attribute("aria-expanded","false")
        assert content.evaluate("(node, previous) => node === previous",editor)
    if page.context.browser.browser_type.name=="chromium" and page.evaluate("navigator.maxTouchPoints>0"):
        from task_touch_gesture import TaskTouch
        for origin,direction in ((notes.locator("article strong"),1),(explorer.locator("[data-folder-open]").first,-1)):
            touch=TaskTouch(page,origin)
            try:
                x,y=touch.x,touch.y
                touch.start()
                touch.move(x+10*direction,y,steps=1)
                expect(notes).to_have_attribute("data-drawer-pan","true")
                page.wait_for_timeout(360)
                touch.move(x+11*direction,y+116)
                expect(notes).to_have_attribute("data-drawer-pan","true")
                touch.move(x+155*direction,y+116)
                touch.end()
            finally:
                touch.close()
            expect(toggle).to_have_attribute("aria-expanded","true" if direction>0 else "false")
        assert content.evaluate("(node, previous) => node === previous",editor)
        print("PASS Notes slow swipe, pause and vertical drift in both directions",flush=True)
    page.set_viewport_size(viewport)
    page.emulate_media(reduced_motion=initial_motion)
    editor.dispose()
    print("PASS floating controls, push drawer, preserved editor and reduced motion",flush=True)
