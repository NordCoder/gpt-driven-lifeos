"""Real editor input, save receipts and navigation recovery; no mock editor."""
import uuid
from playwright.sync_api import expect


def verify_document_editor(page, record, core):
    notes = page.locator("[data-notes-workspace]")
    content = notes.locator(".cm-content")
    live = notes.get_by_role("button", name="Live Preview", exact=True)
    source = notes.get_by_role("button", name="Source", exact=True)
    reading = notes.get_by_role("button", name="Reading", exact=True)
    phase = notes.get_by_role("status", name="Document save status", exact=True)
    entry = notes.get_by_role("button", name=record["title"], exact=True)
    original = record["data"]["body"]
    note_id = record["id"]
    marker = " Кириллица"
    expect(live).to_have_attribute("aria-pressed", "true")
    expect(content).to_be_visible()
    # Source and Live Preview share the same underlying editor state.
    source.click()
    expect(content).to_have_text(original)
    expect(phase).to_have_attribute("data-save-phase", "clean")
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
        expect(notes.get_by_role("button", name="Edit note", exact=True)).to_be_disabled()
        # A second edit must not change the already-submitted frozen request.
        content.press("End")
        page.keyboard.insert_text(" draft")
        expected = original + marker + " draft"
        expect(content).to_have_text(expected)
        notes.get_by_role("button", name="Back to notes", exact=True).click()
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
        source.click()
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
    live.click()
    expect(content.locator(".cm-atomic-strong")).to_be_attached()
    reading.click()
    expect(notes.locator("article strong")).to_be_visible()
    assert core("get", {"id": note_id})["record"]["revision"] == remote["revision"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    print("PASS Atomic document modes, exact retry, detached draft, remote refresh", flush=True)
    return remote
