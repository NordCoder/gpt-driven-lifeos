import json
import re
"""Exercise the active React UI against a synthetic local SQLite fixture."""
import os
import sys
from week_agenda_acceptance import assert_week_agenda, toggle_unscheduled, week_jump
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from task_touch_gesture import long_press_drag
from notes_document_acceptance import verify_document_editor, verify_journal_document, document_option, note_entry, choose_document_mode, expect_document_mode, back_to_notes

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

def list_add_task(scope):
    root = scope.locator('.task-section[data-section-key="unsectioned"]')
    return root.get_by_role("button", name="Add task", exact=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_PATH"), headless=True,
        args=["--no-sandbox"],
    )
    page = browser.new_page(viewport={"width": 1360, "height": 900})
    errors = []
    def observe_response(response):
        if response.status >= 400 and "/api/lifeos/v1/" in response.url:
            args=response.request.post_data_json or {}
            cursor=str(args.get("cursor") or "")
            print("BROWSER HTTP diagnostic:", response.status,
                  response.url.split("/api/lifeos/v1/",1)[1],
                  "kind="+str(args.get("kind") or ""),
                  "cursor="+("synthetic" if cursor.startswith("partial_") else "present" if cursor else "none"),
                  flush=True)

    def observe_page(target):
        target.on("pageerror", lambda error: errors.append(str(error)))
        target.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        target.on("response", observe_response)

    observe_page(page)

    def visit(route, selector):
        page.goto(url + "/lifeos#" + route)
        expect(page.locator(selector).first).to_be_visible()
        expect(page.get_by_text("Workspace unavailable", exact=True)).to_have_count(0)

    try:
        visit("home", ".overview-greeting")
        sidebar = page.locator(".sidebar")
        expect(page.locator(".header").get_by_role("link", name="Telegram settings")).to_have_count(0)
        expect(sidebar.get_by_role("button", name="Add task", exact=True)).to_have_count(0)
        expect(sidebar.get_by_role("button", name="Goals", exact=True)).to_have_count(0)
        expect(sidebar.get_by_role("link", name="Telegram settings")).to_have_count(0)
        sidebar.get_by_role("button", name="More", exact=True).click()
        expect(sidebar.get_by_role("link", name="Telegram settings")).to_have_attribute("href", "/admin")
        sidebar.get_by_role("button", name="More", exact=True).click()
        areas = sidebar.get_by_role("button", name="Areas", exact=True)
        expect(areas).to_have_attribute("aria-expanded", "false")
        areas.click()
        expect(areas).to_have_attribute("aria-expanded", "true")
        expect(sidebar.locator("#sidebar-group-areas")).to_be_visible()
        sidebar.get_by_role("button", name="Expand Study", exact=True).click()
        expect(sidebar.locator("#sidebar-group-areas").get_by_role("button", name="Synthetic goal")).to_be_visible()
        sidebar.get_by_role("button", name="Projects", exact=True).click()
        expect(sidebar.locator("#sidebar-group-areas")).to_have_attribute("aria-hidden", "true")
        expect(sidebar.locator("#sidebar-group-areas")).not_to_be_visible()
        expect(sidebar.locator("#sidebar-group-areas").get_by_role("button", name="Study", exact=True)).to_have_count(0)
        expect(sidebar.locator("#sidebar-group-projects")).to_be_visible()
        sidebar.get_by_role("button", name="Projects", exact=True).click()
        page.screenshot(path=str(output / "overview-desktop.png"))

        # User-controlled compact rail preserves access to hierarchy and is persisted.
        sidebar.get_by_role("button", name="Collapse sidebar", exact=True).click()
        expect(page.locator(".app-shell")).to_have_class(__import__("re").compile(r"is-sidebar-collapsed"))
        expect(sidebar).to_have_css("width", "72px")
        sidebar.get_by_role("button", name="Areas", exact=True).click()
        expect(sidebar.locator("#sidebar-group-areas").get_by_role("button", name="Study", exact=True)).to_be_visible()
        sidebar.get_by_role("button", name="Areas", exact=True).click()
        page.screenshot(path=str(output / "overview-compact-rail.png"))
        page.reload()
        expect(sidebar.get_by_role("button", name="Expand sidebar", exact=True)).to_be_visible()
        sidebar.get_by_role("button", name="Expand sidebar", exact=True).click()
        expect(sidebar).to_have_css("width", "268px")
        sidebar.get_by_role("button", name="More", exact=True).click()
        appearance = sidebar.get_by_role("button", name="Accent color", exact=True)
        for color in ("Violet", "Burgundy"):
            appearance.click()
            menu = page.get_by_role("group", name="Accent color")
            menu.get_by_role("button", name=color, exact=True).click()
            expect(page.locator("html")).to_have_attribute("data-accent", color.lower())
            expect(sidebar).to_have_css("width", "268px")
            expect(appearance).to_be_focused()
        sidebar.get_by_role("button", name="More", exact=True).click()
        expect(page.locator(".overview-greeting")).to_be_visible()

        # Persisted pages use the same validated Core records as GPT/MCP.
        visit("pages", ".pages-index")
        page.locator(".pages-index").get_by_role("button", name="Synthetic dashboard", exact=False).click()
        dashboard = page.locator(".dashboard-page")
        expect(dashboard).to_be_visible()
        expect(dashboard.locator(".dashboard-block")).to_have_count(7)
        expect(dashboard.locator(".dashboard-table")).to_be_visible()
        expect(dashboard.locator(".dashboard-progress").filter(has_text="75%")).to_be_visible()
        expect(dashboard.locator(".dashboard-chart-scroll svg")).to_be_visible()
        expect(dashboard.locator(".dashboard-metric strong")).to_have_text("3")
        expect(dashboard.locator(".dashboard-board")).to_be_visible()
        expect(dashboard.locator(".dashboard-month button")).to_have_count(42)
        expect(dashboard.locator(".dashboard-text")).to_have_text("<script>window.__xss=1</script>")
        expect(dashboard.locator("script, img")).to_have_count(0)
        assert page.evaluate("window.__xss === undefined")
        page.screenshot(path=str(output / "dashboard-desktop.png"))

        visit("pages", ".pages-index")
        page.get_by_role("button", name="New page").click()
        editor = page.get_by_role("dialog", name="Create page")
        expect(editor).to_be_visible()
        editor.get_by_label("Title", exact=True).fill("Browser dashboard")
        editor.get_by_label("Block type", exact=True).select_option("text")
        editor.get_by_role("button", name="Add block", exact=True).click()
        editor.get_by_label("Block title", exact=True).fill("Daily note")
        editor.get_by_label("Text", exact=True).fill("Initial dashboard text")

        # A visual draft can be edited without changing workspace records.
        editor.get_by_role("button", name="+ Metric", exact=True).click()
        canvas = editor.locator(".builder-canvas")
        expect(canvas.locator(".builder-canvas-block")).to_have_count(2)
        editor.get_by_label("Block title", exact=True).fill("Task count")
        editor.get_by_label("Width", exact=True).select_option("2")
        expect(canvas.locator(".builder-canvas-block.is-selected")).to_have_class(re.compile(r"span-2"))
        editor.get_by_role("button", name="Move block 2 up", exact=True).click()
        expect(canvas.locator(".builder-canvas-block").first).to_contain_text("Task count")
        # Pointer reorder must move the entire block, keeping its configuration.
        handle = canvas.get_by_role("button", name="Drag block 1", exact=True)
        handle.scroll_into_view_if_needed()
        source = handle.bounding_box()
        target = canvas.locator(".builder-canvas-block").nth(1).bounding_box()
        page.mouse.move(source["x"] + source["width"] / 2, source["y"] + source["height"] / 2)
        page.mouse.down()
        page.mouse.move(target["x"] + target["width"] / 2, target["y"] + target["height"] / 2, steps=20)
        page.mouse.up()
        expect(canvas.locator(".builder-canvas-block").first).to_contain_text("Daily note")
        # Let the drag sensor remove its post-drop click suppression and restore
        # focus before exercising an independent keyboard reorder action.
        page.wait_for_timeout(150)
        editor.get_by_role("button", name="Move block 2 up", exact=True).press("Enter")
        expect(canvas.locator(".builder-canvas-block").first).to_contain_text("Task count")
        editor.get_by_role("button", name="Preview", exact=True).click()
        preview = editor.locator(".builder-preview")
        expect(preview.locator(".dashboard-metric strong")).to_have_text(re.compile(r"^\d+$"))
        expect(preview.locator(".dashboard-text")).to_have_text("Initial dashboard text")
        expect(preview.locator("[inert]")).to_have_count(1)
        page.screenshot(path=str(output / "workspace-builder-preview.png"))
        editor.get_by_role("button", name="Design", exact=True).click()
        editor.get_by_role("button", name="+ Table", exact=True).click()
        editor.get_by_label("Block title", exact=True).fill("Filtered tasks")
        editor.locator(".builder-settings-group").filter(has=page.get_by_text("Filters (0)", exact=True)).locator("summary").click()
        editor.get_by_role("button", name="+ Filter", exact=True).click()
        editor.get_by_label("Filter 1 field", exact=True).select_option("data.status")
        editor.get_by_label("Filter 1 operator", exact=True).select_option("eq")
        editor.get_by_label("Filter 1 value", exact=True).fill("todo")
        editor.get_by_role("button", name="+ Column", exact=True).click()
        editor.get_by_role("button", name="+ Column", exact=True).click()
        editor.get_by_label("Column 2 field", exact=True).select_option("data.status")
        editor.get_by_label("Column 2 format", exact=True).select_option("badge")
        editor.locator(".builder-inspector").evaluate("el => el.scrollTop = 0")
        editor.locator(".builder-workspace").scroll_into_view_if_needed()
        assert canvas.evaluate("el => el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight")
        page.screenshot(path=str(output / "workspace-builder-desktop.png"))
        editor.get_by_role("button", name="Advanced JSON", exact=True).click()
        draft = json.loads(editor.get_by_label("Layout JSON", exact=True).input_value())
        assert draft[0]["title"] == "Task count" and draft[0]["span"] == 2
        assert draft[2]["filters"] == [{"field": "data.status", "op": "eq", "value": "todo"}]
        assert draft[2]["columns"][1]["field"] == "data.status"
        assert draft[2]["columns"][1]["format"] == "badge"
        editor.get_by_role("button", name="Advanced JSON", exact=True).click()
        editor.get_by_role("button", name="Remove block 3", exact=True).click()
        editor.get_by_role("button", name="Remove block 1", exact=True).click()
        expect(canvas.locator(".builder-canvas-block")).to_have_count(1)
        editor.get_by_label("Pin to Favorites", exact=True).check()
        editor.get_by_label("Show as Overview", exact=True).check()
        editor.get_by_role("button", name="Create", exact=True).click()
        expect(editor).to_have_count(0)
        expect(dashboard.locator(".dashboard-text")).to_have_text("Initial dashboard text")
        page_id = page.url.split("#page:")[-1]
        assert page_id.startswith("los_")
        visit("home", ".dashboard-page")
        expect(page.locator(".header h1")).to_have_text("Browser dashboard")

        # A separate audited record update is visible after explicit refresh.
        # Run the separate request from the same-origin browser, preserving HTTP guards.
        def core_call(operation, args):
            return page.evaluate("""async ({operation, args}) => {
                const response = await fetch('/api/lifeos/v1/' + operation, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {'Content-Type': 'application/json', 'X-LifeOS-Client': '1'},
                    body: JSON.stringify(args)
                });
                return response.json();
            }""", {"operation": operation, "args": args})

        payload = core_call("get", {"id": page_id})
        assert payload["status"] == "ok", payload
        record = payload["record"]
        layout = record["data"]["layout"]
        layout[0]["text"] = "Updated through Core"
        updated = core_call("update", {"id": page_id, "expected_revision": record["revision"], "mutation_key": "browser_dashboard_update", "data": {"layout": layout}})
        assert updated["status"] == "ok", updated
        page_options = page.get_by_role("button", name="Page options", exact=True)
        page_options.click()
        page.get_by_role("button", name="Refresh workspace", exact=True).click()
        expect(dashboard.locator(".dashboard-text")).to_have_text("Updated through Core")
        page_options.click()
        expect(page.get_by_role("button", name="Refresh workspace", exact=True)).to_be_enabled()
        page.keyboard.press("Escape")
        dashboard.get_by_role("button", name="Edit page", exact=True).click()
        editor = page.get_by_role("dialog", name="Edit page")
        expect(editor).to_be_visible()
        editor.get_by_role("button", name="Revision history", exact=True).click()
        expect(editor.get_by_role("button", name="Use revision 1", exact=True)).to_be_visible()
        page.once("dialog", lambda dialog: dialog.accept())
        editor.get_by_role("button", name="Use revision 1", exact=True).click()
        expect(editor.locator(".builder-canvas")).to_contain_text("Initial dashboard text")
        assert core_call("get", {"id": page_id})["record"]["revision"] == updated["record"]["revision"]
        page.once("dialog", lambda dialog: dialog.accept())
        editor.get_by_role("button", name="Use revision " + str(updated["record"]["revision"]), exact=True).click()
        expect(editor.locator(".builder-canvas")).to_contain_text("Updated through Core")
        editor.get_by_label("Show as Overview", exact=True).uncheck()
        editor.get_by_role("button", name="Save changes", exact=True).click()
        expect(editor).to_have_count(0)
        expect(page.locator(".overview-greeting")).to_be_visible()


        # A stale editor must not overwrite an intervening Core update.
        visit("page:" + page_id, ".dashboard-page")
        dashboard.get_by_role("button", name="Edit page", exact=True).click()
        expect(editor).to_be_visible()
        editor.get_by_label("Text", exact=True).fill("Stale draft must not win")
        before_conflict = core_call("get", {"id": page_id})["record"]
        concurrent = core_call("update", {
            "id": page_id, "expected_revision": before_conflict["revision"],
            "mutation_key": "browser_builder_concurrent", "data": {"description": "Concurrent update"},
        })
        assert concurrent["status"] == "ok", concurrent
        errors_before_conflict = len(errors)
        with page.expect_response(lambda response: response.url == url + "/api/lifeos/v1/update" and response.request.method == "POST") as conflict_response:
            editor.get_by_role("button", name="Save changes", exact=True).click()
        assert conflict_response.value.status == 409
        expect(editor.locator(".form-error").filter(has_text="CONFLICT")).to_be_visible()
        expect(editor.get_by_label("Text", exact=True)).to_have_value("Stale draft must not win")
        # Chromium logs the deliberately rejected HTTP request as a console error.
        # Remove only this one expected diagnostic; preserve every other error.
        expected_conflict_log = "Failed to load resource: the server responded with a status of 409 (Conflict)"
        assert errors[errors_before_conflict:] == [expected_conflict_log], errors
        del errors[errors_before_conflict:]
        assert core_call("get", {"id": page_id})["record"]["data"]["layout"][0]["text"] == "Updated through Core"
        editor.get_by_role("button", name="Cancel", exact=True).click()
        expect(editor).to_have_count(0)
        visit("home", ".overview-greeting")

        # Search, persistent favorite, and legacy route compatibility.
        expect(page.locator(".sidebar-group").first.get_by_role("button", name="Synthetic project")).to_be_visible()
        previous_url = page.url
        page.keyboard.press("Control+k")
        palette = page.get_by_role("dialog", name="Command palette")
        expect(palette).to_be_visible()
        assert page.url == previous_url
        search = page.get_by_role("textbox", name="Search all records")
        expect(search).to_be_focused()
        expect(search).to_have_css("outline-style", "none")
        expect(page.locator(".workspace-search-field")).to_have_css("border-color", "rgb(146, 146, 155)")
        page.keyboard.press("Escape")
        expect(palette).to_have_count(0)
        assert page.url == previous_url
        # The search dialog owns a snapshot. A change to folder access must
        # dismiss it even when the route and the underlying task list stay put.
        page.keyboard.down("AltRight")
        page.keyboard.press("f")
        page.keyboard.up("AltRight")
        expect(search).to_be_focused()
        expect(palette).to_have_attribute("aria-modal", "true")
        search.fill("Synthetic")
        page.evaluate("window.dispatchEvent(new StorageEvent('storage', {key: 'lifeos.folder-access'}))")
        expect(palette).to_have_count(0)
        expect(page.locator(".overview-greeting")).to_be_visible()
        assert page.url == previous_url
        sidebar.get_by_role("button", name="Search", exact=True).click()
        expect(search).to_have_value("")
        expect(palette).to_be_visible()
        search.fill("SYNTHETIC GOAL")
        expect(palette.get_by_role("button", name="Synthetic goal")).to_be_visible()
        search.press("Enter")
        expect(palette).to_have_count(0)
        expect(page.locator(".goal-page")).to_be_visible()
        project_link = page.locator(".goal-page").get_by_role("button", name="Synthetic project")
        expect(project_link).to_be_visible()
        project_link.click()
        expect(page.locator(".project-view")).to_be_visible()
        expect(page.locator(".project-metrics, .project-progress, .project-template")).to_have_count(0)
        expect(page.locator(".project-view .task-list-filter")).to_have_count(0)
        expect(page.get_by_role("button",name="Project options",exact=True)).to_be_visible()
        expect(page.locator(".header h1")).to_have_text("Synthetic project")
        expect(page.locator(".header-favorite")).to_have_count(0)
        options = page.get_by_role("button", name="Project options", exact=True)
        for label in ("Remove from Favorites", "Pin to Favorites"):
            options.click()
            action = page.get_by_role("button", name=label, exact=True)
            expect(action).to_be_enabled()
            action.click()
        options.click()
        expect(page.get_by_role("button", name="Remove from Favorites", exact=True)).to_be_enabled()
        page.keyboard.press("Escape")
        expect(page.locator(".project-view").get_by_role("button",name="Edit project",exact=True)).to_have_count(0)
        expect(page.locator(".header-filter, .mobile-filter-toggle")).to_have_count(0)
        expect(page.get_by_role("button", name="Search workspace", exact=True)).to_be_visible()
        project_route = page.url
        expect(page.locator(".project-view .linked-notes")).to_have_count(0)
        options.click()
        page.get_by_role("group", name="Project options", exact=True).get_by_role("button", name="Notes", exact=True).click()
        notes = page.locator("[data-notes-workspace]")
        expect(notes).to_be_visible()
        assert page.url.endswith("#notes:project:" + project_route.split("#project:")[-1])
        notes.get_by_role("button", name="New note", exact=True).click()
        form = notes.get_by_role("form", name="New document", exact=True)
        form.get_by_label("Title", exact=True).fill("Project Markdown fixture")
        form.get_by_label("Folder",exact=True).fill("Work/Ideas")
        form.get_by_label("Tags",exact=True).fill("notes, project")
        form.get_by_role("button", name="Create note", exact=True).click()
        expect(form).to_have_count(0)
        choose_document_mode(page,"source")
        content = notes.locator(".cm-content")
        content.click()
        page.keyboard.insert_text("**Portable** journal")
        expect(notes.get_by_role("status",name="Document save status",exact=True)).to_have_attribute("data-save-phase","clean")
        choose_document_mode(page,"reading")
        expect(notes.locator("article strong")).to_have_text("Portable")
        back_to_notes(page)
        record = next(item for item in core_call("list", {"kind":"JournalEntry","project_id":project_route.split("#project:")[-1],"full":True,"limit":50})["items"] if item["title"]=="Project Markdown fixture")
        entry = note_entry(notes,record["id"],record["title"])
        expect(entry).to_be_visible()
        notes.get_by_role("button", name="Work/Ideas", exact=True).click()
        expect(notes.get_by_label("Search notes",exact=True)).to_have_count(0)
        notes.get_by_role("button",name="Explorer filters",exact=True).click()
        notes.get_by_label("Filter tag", exact=True).select_option("project")
        notes.get_by_label("Search notes", exact=True).fill("Portable")
        expect(entry).to_be_visible()
        entry.click()
        verify_document_editor(page, record, core_call)
        expect(notes.locator("article strong")).to_have_text("Portable")
        document_option(page,"Edit note",inspect_only=True)
        viewport = page.viewport_size
        page.set_viewport_size({"width":390,"height":844})
        expect(notes.get_by_role("complementary", name="Documents")).not_to_be_visible()
        expect(notes.locator("article strong")).to_be_visible()
        back_to_notes(page)
        expect(entry).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        page.set_viewport_size(viewport)
        visit("journal", ".journal-list")
        expect(page.get_by_text("Project Markdown fixture", exact=True)).to_have_count(0)
        expect(page.get_by_text("Synthetic study note", exact=True)).to_have_count(0)
        verify_journal_document(page, core_call)
        page.goto(project_route)
        expect(page.locator(".project-view")).to_be_visible()
        page.screenshot(path=str(output / "project-desktop.png"))
        page.get_by_role("button",name="Project options",exact=True).click()
        page.get_by_role("button", name="Add record",exact=True).click()
        page.get_by_role("dialog", name="Add record").get_by_text("Task", exact=True).click()
        task_editor = page.get_by_role("dialog", name="Create task")
        expect(task_editor).to_be_visible()
        expect(task_editor.get_by_role("button", name="More properties", exact=True)).to_have_count(0)
        expect(task_editor.get_by_role("button", name="Project", exact=True)).to_contain_text("Synthetic project")
        task_editor.get_by_role("button", name="Cancel", exact=True).click()
        expect(task_editor).to_have_count(0)
        visit("tasks", ".task-list-view")
        expect(page.locator(".header h1")).to_have_text("Filters & Labels")
        def open_view_filter():
            page.get_by_role("button", name="Search workspace", exact=True).click()
            dialog=page.get_by_role("dialog",name="Command palette",exact=True)
            dialog.get_by_role("button",name="This view",exact=False).click()
            return dialog, dialog.get_by_role("textbox",name="Filter this view",exact=True)

        def apply_view_filter(value):
            dialog, field=open_view_filter()
            field.fill(value)
            dialog.get_by_role("button",name="Apply filter",exact=True).click()
            expect(dialog).to_have_count(0)

        filter_dialog, filter_input = open_view_filter()
        expect(filter_input).to_be_focused()
        expect(filter_input).to_have_css("outline-style", "none")
        expect(filter_input).to_have_css("box-shadow", "none")
        expect(filter_dialog.locator(".workspace-search-field")).to_have_css("border-color", "rgb(146, 146, 155)")
        expect(filter_dialog.locator(".workspace-search-field")).to_have_css("outline-style", "none")
        page.screenshot(path=str(output / "filter-focus-desktop.png"))
        page.keyboard.press("Escape")
        expect(filter_dialog).to_have_count(0)
        page.get_by_label("Label", exact=True).focus()
        expect(page.get_by_label("Label", exact=True)).to_have_css("outline-color", "rgb(146, 146, 155)")
        expect(page.get_by_label("Label", exact=True)).to_have_css("outline-width", "1px")
        page.get_by_label("Label", exact=True).select_option("synthetic")
        expect(page.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(page.get_by_text("Synthetic study task", exact=True)).to_have_count(0)
        page.get_by_role("button", name="Save current filter", exact=True).click()
        page.get_by_label("Filter name", exact=True).fill("Synthetic saved filter")
        page.get_by_role("button", name="Save filter", exact=True).click()
        page.get_by_role("button", name="Pin Synthetic saved filter", exact=True).click()
        page.get_by_label("Label", exact=True).select_option("")
        page.reload()
        expect(sidebar.get_by_role("button", name="Open filter Synthetic saved filter", exact=True)).to_be_visible()
        sidebar.get_by_role("button", name="Open filter Synthetic saved filter", exact=True).click()
        expect(page.get_by_label("Label", exact=True)).to_have_value("synthetic")
        expect(page.get_by_text("Synthetic study task", exact=True)).to_have_count(0)
        page.get_by_role("button", name="Remove filter Synthetic saved filter", exact=True).click()
        page.get_by_label("Label", exact=True).select_option("")
        expect(page.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        task = page.locator(".task-row").filter(has_text="Synthetic root task")
        expect(task).not_to_contain_text("NORMAL")
        expect(task).not_to_contain_text("No due date")
        task.hover()
        action = task.get_by_role("button", name="Actions for Synthetic root task")
        action.click()
        menu = page.get_by_role("group", name="Actions for Synthetic root task", exact=True)
        expect(menu.get_by_role("button", name="Add subtask", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(action).to_be_focused()
        page.screenshot(path=str(output / "tasks-desktop.png"))
        list_add_task(page).click()
        inline = page.get_by_role("form", name="Quick add task")
        expect(inline).to_be_visible()
        inline.get_by_role("textbox", name="Task name").fill("Browser acceptance task")
        expect(inline.get_by_role("button", name="More options", exact=True)).to_have_count(0)
        expect(page.get_by_role("dialog", name="Create task")).to_have_count(0)
        inline.get_by_role("button", name="Deadline", exact=True).click()
        popup = inline.locator(".quick-add-popover")
        expect(popup).to_be_visible()
        assert popup.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
        }""")
        assert popup.evaluate("""el => {
            const caption = el.querySelector('[data-calendar-navigation]').getBoundingClientRect();
            const weekdays = el.querySelector('[data-calendar-weekdays]').getBoundingClientRect();
            return caption.bottom <= weekdays.top + 1;
        }""")
        page.screenshot(path=str(output / "unified-composer-desktop.png"))
        popup.get_by_role("button", name="Done", exact=True).click()
        inline.get_by_role("textbox", name="Task name").press("Control+Enter")
        expect(inline).to_have_count(0)
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_be_visible()
        expect(page.locator(".task-sections > .task-section").first).to_have_attribute("data-section-key", "unsectioned")
        expect(page.locator(".list-summary, .section-count")).to_have_count(0)
        compact_row = page.locator(".task-row").filter(has_text="Browser acceptance task")
        expect(compact_row.locator(".task-row-title")).to_have_css("font-size", "14px")
        expect(compact_row.locator(".task-row-circle")).to_have_css("width", "18px")
        assert compact_row.evaluate("""el => {
            const divider = getComputedStyle(el, '::after');
            const title = el.querySelector('.task-row-name').getBoundingClientRect();
            const row = el.getBoundingClientRect();
            return divider.height === '1px' &&
                Math.abs(parseFloat(divider.insetInlineStart) - (title.left - row.left)) <= 1;
        }""")
        assert compact_row.bounding_box()["height"] <= 42, compact_row.bounding_box()
        # Existing task opens in the current two-column desktop Task View.
        page.get_by_role("button", name="Browser acceptance task", exact=True).click()
        inspector = page.get_by_role("dialog", name="Edit task")
        expect(inspector).to_be_visible()
        expect(inspector.locator(".desktop-task-properties")).to_be_visible()
        assert inspector.evaluate("el => Math.abs(el.getBoundingClientRect().left - (innerWidth - el.getBoundingClientRect().right)) < 3")
        page.screenshot(path=str(output / "task-inspector-desktop.png"))
        page.keyboard.press("Escape")
        expect(inspector).to_have_count(0)
        # Rejected completion must restore the ordinary row without losing the task.
        def reject_completion(route):
            route.fulfill(status=409, json={"status": "error", "error": {"code": "REVISION_CONFLICT"}})

        error_count = len(errors)
        page.route("**/api/lifeos/v1/complete_tree", reject_completion)
        page.get_by_role("button", name="Complete Browser acceptance task").click()
        expect(page.get_by_text("REVISION_CONFLICT", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Complete Browser acceptance task")).to_be_enabled()
        page.unroute("**/api/lifeos/v1/complete_tree", reject_completion)
        # Chromium emits exactly one console error for our intentional HTTP 409.
        expected_conflict = errors[error_count:]
        assert len(expected_conflict) == 1 and "409 (Conflict)" in expected_conflict[0], expected_conflict
        del errors[error_count:]

        # A controlled network pause proves completion feedback precedes the server response.
        completion_requests = []

        def hold_completion(route):
            request = route.request
            if request.method == "POST" and "complete_tree" in request.url:
                completion_requests.append(route)
            else:
                route.continue_()

        page.route("**/api/lifeos/v1/**", hold_completion)
        with page.expect_request("**/api/lifeos/v1/complete_tree"):
            page.get_by_role("button", name="Complete Browser acceptance task").click()
        row = page.locator(".task-row").filter(has_text="Browser acceptance task")
        # The request is held indefinitely; the exit must finish without a server response.
        assert len(completion_requests) == 1
        expect(row).to_have_count(0, timeout=1500)
        expect(page.get_by_text("Task completed", exact=True)).to_have_count(0)
        completion_requests[0].continue_()
        expect(page.get_by_text("Task completed", exact=True)).to_be_visible()
        page.unroute("**/api/lifeos/v1/**", hold_completion)
        expect(page.get_by_role("button", name="Undo", exact=True)).to_be_visible()
        with page.expect_request("**/api/lifeos/v1/restore_tree"):
            page.get_by_role("button", name="Undo", exact=True).click()
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_be_visible()
        page.get_by_role("button", name="Complete Browser acceptance task").click()
        expect(page.get_by_text("Task completed", exact=True)).to_be_visible()
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_have_count(0)
        visit("completed", ".completed-group")
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_be_visible()

        # Archive an existing completed task through the inspector and verify undo and restore.
        page.get_by_role("button", name="Browser acceptance task", exact=True).click()
        inspector = page.get_by_role("dialog", name="Edit task")
        inspector.get_by_role("button", name="Task actions", exact=True).click()
        expect(inspector.get_by_role("button", name="Archive task", exact=True)).to_be_visible()
        archive_requests = []
        def hold_archive(route):
            archive_requests.append(route)
        page.route("**/api/lifeos/v1/archive", hold_archive)
        with page.expect_request("**/api/lifeos/v1/archive"):
            inspector.get_by_role("button", name="Archive task", exact=True).click()
        expect(inspector).to_have_count(0)
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_have_count(0, timeout=1500)
        expect(page.get_by_text("Task archived", exact=True)).to_have_count(0)
        assert len(archive_requests) == 1
        archive_requests[0].continue_()
        expect(page.get_by_text("Task archived", exact=True)).to_be_visible()
        page.unroute("**/api/lifeos/v1/archive", hold_archive)
        visit("archive", ".archive-page")
        archived_row = page.locator(".archive-task").filter(has_text="Browser acceptance task")
        expect(archived_row).to_be_visible()
        apply_view_filter("Browser acceptance task")
        expect(archived_row).to_be_visible()
        page.screenshot(path=str(output / "archive-desktop.png"))
        archived_row.get_by_role("button", name="Restore Browser acceptance task").click()
        expect(page.get_by_text("Task restored", exact=True)).to_be_visible()
        expect(archived_row).to_have_count(0)
        expect(page.get_by_role("button", name="Undo", exact=True)).to_have_count(0)
        visit("completed", ".completed-group")
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_be_visible()
        # Row action archive can be undone using the confirmed revision.
        page.locator(".task-row").filter(has_text="Browser acceptance task").get_by_role("button", name="Actions for Browser acceptance task").click()
        page.get_by_role("button", name="Archive task", exact=True).click()
        expect(page.get_by_text("Task archived", exact=True)).to_be_visible()
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(page.get_by_text("Task restored", exact=True)).to_be_visible()
        expect(page.get_by_text("Browser acceptance task", exact=True)).to_be_visible()

        # Create dedicated reorder fixtures without modifying the original week task.
        visit("inbox", ".inbox-unified")
        inbox_options = page.get_by_role("button", name="Inbox options", exact=True)
        expect(inbox_options).not_to_have_attribute("aria-busy", "true")
        section = core_call("create", {"kind": "Section", "title": "Browser reorder section",
            "mutation_key": "browser_reorder_section", "data": {"scope_type": "global", "position": 100}})["record"]
        order_a = core_call("create", {"kind": "Task", "title": "Browser reorder A",
            "mutation_key": "browser_reorder_a", "data": {"position": 100, "section_id": section["id"]}})["record"]
        order_b = core_call("create", {"kind": "Task", "title": "Browser reorder B",
            "mutation_key": "browser_reorder_b", "data": {"position": 200, "section_id": section["id"]}})["record"]
        order_child = core_call("create", {"kind": "Task", "title": "Browser reorder child",
            "mutation_key": "browser_reorder_child", "data": {"parent_id": order_a["id"]}})["record"]
        # Refresh now lives in the Inbox options menu. Hold the first Task
        # read to verify its local busy indicator and retained list.
        held_refresh = []

        def hold_inbox_refresh(route):
            if route.request.post_data_json.get("kind") == "Task" and not held_refresh:
                held_refresh.append(route)
            else:
                route.continue_()

        inbox_menu = page.get_by_role("group", name="Inbox options", exact=True)
        expect(page.locator(".inbox-unified .task-list-filter")).to_have_count(0)
        expect(page.get_by_role("button", name="Refresh workspace", exact=True)).to_have_count(0)
        page.route("**/api/lifeos/v1/list", hold_inbox_refresh)
        inbox_options.click()
        with page.expect_request(lambda request: request.url.endswith("/api/lifeos/v1/list")
                                 and request.method == "POST"
                                 and request.post_data_json.get("kind") == "Task"):
            inbox_menu.get_by_role("button", name="Refresh workspace", exact=True).click()
        expect(inbox_options).to_have_attribute("aria-busy", "true")
        expect(inbox_options.locator(".ui-spinner")).to_be_visible()
        expect(page.locator(".inbox-unified")).to_be_visible()
        inbox_options.click()
        expect(inbox_menu.get_by_role("button", name="Refresh workspace", exact=True)).to_be_disabled()
        expect(inbox_menu.get_by_role("button", name="Sorting", exact=True)).to_be_enabled()
        page.keyboard.press("Escape")
        expect(inbox_options).to_be_focused()
        assert len(held_refresh) == 1
        held_refresh[0].continue_()
        expect(inbox_options).not_to_have_attribute("aria-busy", "true")
        page.unroute("**/api/lifeos/v1/list", hold_inbox_refresh)
        lane = page.locator('.task-section[data-section-key="' + section["id"] + '"]')
        expect(lane.get_by_text("Browser reorder A", exact=True)).to_be_visible()
        expect(lane.get_by_text("Browser reorder B", exact=True)).to_be_visible()
        a_row = lane.locator(".task-row").filter(has_text="Browser reorder A")
        a_row.get_by_role("button", name="Actions for Browser reorder A").click()
        page.get_by_role("button", name="Move task down", exact=True).click()
        expect(page.get_by_text("Task order saved", exact=True)).to_be_visible()
        expect(lane.locator(".task-order-root").first).to_contain_text("Browser reorder B")
        page.reload()
        expect(lane.locator(".task-order-root").first).to_contain_text("Browser reorder B")
        a_handle = lane.get_by_role("button", name="Drag Browser reorder A", exact=True)
        a_handle.scroll_into_view_if_needed()
        source = a_handle.bounding_box()
        target = list_add_task(page).bounding_box()
        page.mouse.move(source["x"] + source["width"] / 2, source["y"] + source["height"] / 2)
        page.mouse.down()
        page.mouse.move(target["x"] + target["width"] / 2, target["y"] + target["height"] / 2, steps=20)
        page.mouse.up()
        expect(page.get_by_text("Task order saved", exact=True)).to_be_visible()
        plain = page.locator('.task-section[data-section-key="unsectioned"]')
        expect(plain.get_by_text("Browser reorder A", exact=True)).to_be_visible()
        expect(plain.get_by_text("Browser reorder child", exact=True)).to_be_visible()
        saved_a = core_call("get", {"id": order_a["id"]})["record"]
        saved_child = core_call("get", {"id": order_child["id"]})["record"]
        assert saved_a["data"].get("section_id") is None
        assert saved_child["data"]["parent_id"] == order_a["id"] and saved_child["revision"] == order_child["revision"]
        def move_child(fraction, expected_parent):
            handle = page.get_by_role("button", name="Drag Browser reorder child", exact=True)
            destination = lane.locator(".task-order-root").filter(has_text="Browser reorder B")
            destination.scroll_into_view_if_needed()
            box = destination.bounding_box()
            with page.expect_response("**/api/lifeos/v1/move_tree") as pending:
                start = handle.bounding_box()
                page.mouse.move(start["x"] + start["width"]/2, start["y"] + start["height"]/2)
                page.mouse.down()
                page.mouse.move(box["x"] + box["width"] * fraction, box["y"] + box["height"]/2, steps=20)
                expect(lane.locator(".task-nest-target.active" if expected_parent else ".is-order-before")).to_be_visible()
                page.mouse.up()
            assert pending.value.ok, pending.value.status
            expect(handle).to_be_enabled()
            child = core_call("get", {"id": order_child["id"]})["record"]
            assert child["data"].get("parent_id") == expected_parent
            assert child["data"]["section_id"] == section["id"]
        move_child(0.82, order_b["id"])
        move_child(0.35, None)
        for fixture in (order_a, order_b, order_child, section):
            current = core_call("get", {"id": fixture["id"]})["record"]
            assert core_call("archive", {"id": current["id"], "expected_revision": current["revision"],
                "mutation_key": "browser_reorder_cleanup_" + current["id"]})["status"] == "ok"

        visit("today", ".today-page")
        previous_url = page.url
        page.keyboard.press("Control+k")
        expect(palette.get_by_role("button", name="Quick capture")).to_have_count(0)
        palette.get_by_role("button", name="New task", exact=False).click()
        expect(palette).to_have_count(0)
        composer = page.get_by_role("dialog", name="Create task")
        expect(composer).to_be_visible()
        composer.get_by_role("textbox", name="Task name").fill("Browser timed task fixture")
        composer.get_by_role("button", name="Scheduled", exact=True).click()
        schedule = composer.locator(".quick-add-popover-schedule")
        expect(schedule).to_be_visible()
        expect(schedule).to_have_css("scrollbar-width", "none")
        expect(schedule.locator("[data-calendar-scroll]")).to_have_css("scrollbar-width", "thin")
        natural=schedule.get_by_role("textbox",name="Schedule from text",exact=True)
        natural.fill("2027-01-05")
        natural.press("Enter")
        schedule.get_by_role("button",name="Time",exact=True).click()
        schedule.get_by_label("Scheduled time", exact=True).fill("09:15")
        schedule.get_by_role("button",name="Done with time",exact=True).click()
        schedule.get_by_role("button", name="Done", exact=True).click()
        composer.get_by_role("button", name="Add task", exact=True).click()
        expect(composer).to_have_count(0)
        assert page.url == previous_url
        records = core_call("list", {"kind": "Task", "full": True, "limit": 50})
        record = next(item for item in records["items"] if item["title"] == "Browser timed task fixture")
        assert record["data"]["scheduled_has_time"] is True
        assert record["data"].get("due_date") is None
        assert page.evaluate("(value) => new Date(value).getHours() === 9 && new Date(value).getMinutes() === 15", record["data"]["scheduled_at"])
        archived = core_call("archive", {"id": record["id"], "expected_revision": record["revision"], "mutation_key": "browser_timed_task_archive"})
        assert archived["status"] == "ok", archived
        expect(page.locator(".today-page").get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(page.locator(".today-page").get_by_text("Synthetic calendar event", exact=True)).to_be_visible()
        page.screenshot(path=str(output / "today-desktop.png"))

        visit("week", ".week-view")
        expect(page.locator(".week-view-day")).to_have_count(7)
        expect(page.locator(".week-view-task select")).to_have_count(0)
        expect(page.locator(".week-view-day .week-view-empty")).to_have_count(7)
        root_card = page.locator(".week-view-task").filter(has_text="Synthetic root task")
        old_day = root_card.locator("xpath=ancestor::section[contains(@class,'week-view-day')]").get_attribute("id")[9:]
        days = page.locator(".week-view-day").evaluate_all("(nodes) => nodes.map(n => n.id.slice(9))")
        target = next(day for day in days if day != old_day)
        target_lane = page.locator("#week-day-" + target)
        moves = []
        def hold_move(route):
            moves.append(route)

        def take_move():
            # Request events can precede dispatch of the route callback. Pump
            # Playwright's event loop until that specific interception arrives.
            deadline = time.monotonic() + 5
            while not moves and time.monotonic() < deadline:
                page.wait_for_timeout(20)
            assert len(moves) == 1, f"Expected one intercepted move, got {len(moves)}"
            return moves.pop()

        def drag_card(card, lane):
            handle = card.locator(".week-view-drag")
            handle.scroll_into_view_if_needed()
            start = handle.bounding_box()
            end = lane.bounding_box()
            page.mouse.move(start["x"] + start["width"]/2, start["y"] + start["height"]/2)
            page.mouse.down()
            page.mouse.move(start["x"] + start["width"]/2 + 8, start["y"] + start["height"]/2, steps=4)
            expect(page.locator(".week-drag-overlay")).to_be_visible()
            page.mouse.move(end["x"] + end["width"]/2, end["y"] + min(60, end["height"]/2), steps=18)
            page.mouse.up()

        page.route("**/api/lifeos/v1/update", hold_move)
        with page.expect_request("**/api/lifeos/v1/update"):
            drag_card(root_card, target_lane)
        expect(target_lane.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(target_lane.locator(".week-move-state")).to_have_count(0)
        take_move().continue_()
        expect(page.get_by_text("Scheduled for " + target, exact=True)).to_be_visible()
        expect(target_lane.locator(".week-move-state")).to_have_count(0)

        # Definitive rejection restores the confirmed lane before another fetch.
        origin_lane = page.locator("#week-day-" + old_day)
        with page.expect_request("**/api/lifeos/v1/update"):
            drag_card(target_lane.locator(".week-view-task").filter(has_text="Synthetic root task"), origin_lane)
        expect(origin_lane.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        take_move().fulfill(status=200, json={"status":"error","error":{"code":"REVISION_CONFLICT"}})
        expect(target_lane.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(page.get_by_text("Could not move task. Restored last confirmed position (REVISION_CONFLICT).", exact=True)).to_be_visible()
        page.unroute("**/api/lifeos/v1/update", hold_move)

        # Deadline-only tasks belong to Unscheduled, not a calendar lane.
        backlog = page.locator(".week-unscheduled")
        expect(backlog).to_have_count(0)
        toggle_unscheduled(page)
        expect(backlog.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        backlog.get_by_label("Unscheduled project").select_option(label="Synthetic project")
        expect(backlog.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        backlog.get_by_label("Unscheduled project").select_option("inbox")
        expect(backlog.get_by_text("Synthetic study task", exact=True)).to_have_count(0)
        backlog.get_by_label("Unscheduled project").select_option("")
        backlog.get_by_label("Search unscheduled tasks").fill("Synthetic study")
        expect(backlog.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        expect(backlog.get_by_label("Select Synthetic study task", exact=True)).to_be_visible()
        backlog.get_by_label("Select Synthetic study task", exact=True).check()
        expect(backlog.get_by_text("1 selected", exact=True)).to_be_visible()
        backlog.get_by_label("Search unscheduled tasks").fill("no matching task")
        expect(backlog.get_by_text("No matching tasks.", exact=True)).to_be_visible()
        backlog.get_by_label("Search unscheduled tasks").fill("")

        # Lost/invalid response is not a definitive rejection. Retry identical request.
        page.route("**/api/lifeos/v1/update", hold_move)
        with page.expect_request("**/api/lifeos/v1/update"):
            drag_card(target_lane.locator(".week-view-task").filter(has_text="Synthetic root task"), origin_lane)
        request = take_move()
        frozen = request.request.post_data_json
        request.fulfill(status=200, json={"unexpected": True})
        expect(origin_lane.locator(".week-move-state")).to_contain_text("Not confirmed")
        with page.expect_request("**/api/lifeos/v1/update"):
            origin_lane.locator(".week-move-state").get_by_role("button", name="Retry").click()
        retry = take_move()
        assert retry.request.post_data_json == frozen
        retry.continue_()
        expect(page.get_by_text("Scheduled for " + old_day, exact=True)).to_be_visible()
        expect(origin_lane.locator(".week-move-state")).to_have_count(0)
        page.unroute("**/api/lifeos/v1/update", hold_move)

        page.screenshot(path=str(output / "week-desktop.png"))

        # Two independent revision-checked updates from the grouped task pool.
        # Use dedicated fixture tasks, then archive them so subsequent checks
        # of the original project and calendar fixtures remain unchanged.
        batch_tasks = []
        for index in (1, 2):
            payload = core_call("create", {
                "kind": "Task", "title": f"Batch fixture {index}",
                "mutation_key": f"browser_batch_create_{index}",
                "data": {"status": "todo", "due_date": old_day},
            })
            assert payload["status"] == "ok", payload
            batch_tasks.append(payload["record"])
        page.get_by_role("button",name="Page options",exact=True).click()
        page.get_by_role("button", name="Refresh workspace", exact=True).click()
        backlog.get_by_label("Search unscheduled tasks").fill("Batch fixture")
        expect(backlog.get_by_text("Batch fixture 1", exact=True)).to_be_visible()
        expect(backlog.get_by_text("Batch fixture 2", exact=True)).to_be_visible()
        backlog.get_by_label("Select visible", exact=True).check()
        backlog.locator('[data-schedule-day="'+target+'"]').click()
        backlog.get_by_role("button", name="Schedule selected", exact=True).click()
        expect(backlog.locator(".week-batch-result")).to_contain_text("2 scheduled · 0 rejected · 0 unconfirmed")
        for record in batch_tasks:
            saved = core_call("get", {"id": record["id"]})["record"]
            assert saved["data"]["due_date"] == old_day
            assert saved["project_id"] == record["project_id"]
            assert saved["data"]["scheduled_at"]
            expect(target_lane.get_by_text(record["title"], exact=True)).to_be_visible()
            archived = core_call("archive", {
                "id": saved["id"], "expected_revision": saved["revision"],
                "mutation_key": "browser_batch_archive_" + saved["id"],
            })
            assert archived["status"] == "ok", archived
        backlog.get_by_label("Search unscheduled tasks").fill("")
        page.get_by_role("button", name="Page options", exact=True).click()
        page.get_by_role("button", name="Refresh workspace", exact=True).click()

        visit("calendar", ".calendar-view")
        expect(page.locator(".month-day")).to_have_count(42)
        grid = page.locator(".month-grid")
        expect(grid.get_by_text("Synthetic calendar event", exact=True)).to_be_visible()
        page.get_by_role("button", name="Deadlines", exact=True).click()
        expect(grid.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        expect(grid.get_by_text("Synthetic calendar event", exact=True)).to_be_visible()
        page.get_by_role("button", name="Scheduled", exact=True).click()
        expect(grid.get_by_text("Synthetic root task", exact=True)).to_be_visible()
        page.get_by_role("button", name="Events", exact=True).click()
        expect(grid.get_by_text("Synthetic calendar event", exact=True)).to_have_count(0)
        expect(grid.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        page.locator(".month-day.current .calendar-day-select").click()
        expect(page.locator(".calendar-agenda").get_by_text("Synthetic study task", exact=True)).to_be_visible()
        page.screenshot(path=str(output / "calendar-desktop.png"))
        calendar = page.locator(".calendar-view")
        periods = calendar.get_by_role("group", name="Calendar period")
        selected_day = page.locator(".month-day.current time").get_attribute("datetime")
        periods.get_by_role("button", name="Week", exact=True).click()
        timeline = calendar.locator(".calendar-timeline")
        expect(timeline.locator(".timeline-head .timeline-day-heading")).to_have_count(7)
        expect(timeline.locator("[data-hour]")).to_have_count(24)
        assert calendar.locator(".calendar-timeline-scroll").evaluate("el => el.scrollTop > 0")
        assert calendar.locator(".calendar-timeline-scroll").evaluate("""el => {
            const header = el.querySelector('.timeline-sticky').getBoundingClientRect();
            const bounds = el.getBoundingClientRect();
            return Math.abs(header.top - bounds.top) <= 3;
        }""")
        expect(timeline.locator(".timeline-all-day").get_by_text("Synthetic study task", exact=True)).to_be_visible()
        page.screenshot(path=str(output / "calendar-week-desktop.png"))
        periods.get_by_role("button", name="Day", exact=True).click()
        expect(timeline.locator(".timeline-head .timeline-day-heading")).to_have_count(1)
        calendar.get_by_role("button", name="Next day", exact=True).click()
        calendar.get_by_role("button", name="Today", exact=True).click()
        expect(timeline.locator('.timeline-all-day [data-day="' + selected_day + '"]')).to_be_visible()
        calendar.locator(".calendar-agenda").get_by_role("button", name="Deadline", exact=True).click()
        composer = page.get_by_role("dialog", name="Create task")
        expect(composer).to_be_visible()
        composer.get_by_role("textbox", name="Task name").fill("Browser calendar deadline")
        composer.get_by_role("button", name="Add task", exact=True).click()
        expect(composer).to_have_count(0)
        expect(timeline.locator(".timeline-all-day").get_by_text("Browser calendar deadline", exact=True)).to_be_visible()
        calendar.get_by_role("button", name="Add task on " + selected_day + " at 09:00", exact=True).click()
        expect(composer).to_be_visible()
        composer.get_by_role("textbox", name="Task name").fill("Browser calendar timed task")
        composer.get_by_role("button", name="Add task", exact=True).click()
        expect(composer).to_have_count(0)
        timed_row = timeline.locator('[data-hour="9"]').get_by_text("Browser calendar timed task", exact=True)
        timed_row.scroll_into_view_if_needed()
        expect(timed_row).to_be_visible()
        page.screenshot(path=str(output / "calendar-day-desktop.png"))
        tasks = core_call("list", {"kind": "Task", "full": True, "limit": 50})["items"]
        deadline = next(row for row in tasks if row["title"] == "Browser calendar deadline")
        timed = next(row for row in tasks if row["title"] == "Browser calendar timed task")
        assert deadline["data"]["due_date"] == selected_day and not deadline["data"].get("scheduled_at")
        assert timed["data"]["scheduled_has_time"] is True and not timed["data"].get("due_date")
        assert page.evaluate("(value) => new Date(value).getHours() === 9", timed["data"]["scheduled_at"])
        for row in (deadline, timed):
            assert core_call("archive", {"id": row["id"], "expected_revision": row["revision"],
                "mutation_key": "browser_calendar_cleanup_" + row["id"]})["status"] == "ok"

        visit("areas", ".collection-grid")
        page.locator(".collection-grid").get_by_role("button", name="Study", exact=False).click()
        expect(page.locator(".area-detail").get_by_role("heading", name="Subjects", exact=True)).to_have_count(1)
        expect(page.locator(".study-subject-toggle")).to_be_visible()
        page.locator(".study-subject-toggle").click()
        expect(page.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        expect(page.get_by_text("Synthetic study note", exact=True)).to_have_count(0)
        expect(page.locator(".study-task .task-row").get_by_text("Synthetic study task", exact=True)).to_be_visible()
        expect(page.locator(".study-subject-state")).to_have_css("color", "rgb(240, 203, 127)")
        expect(page.get_by_role("button", name="Open subject", exact=True)).to_have_count(0)
        expect(page.locator(".study-subject-content .subject-score")).to_have_count(0)
        page.screenshot(path=str(output / "study-desktop.png"))
        study_route = page.url
        page.locator(".study-notes-link").click()
        expect(page.locator("[data-notes-workspace]").get_by_role("button",name="Synthetic study note",exact=True)).to_be_visible()
        page.goto(study_route)
        expect(page.locator(".area-detail")).to_be_visible()

        # Configure an existing area's native mode and reuse the exact same
        # WorkspacePage that was edited through Core earlier in this scenario.
        area_id = page.url.split("#area:")[-1]
        tables = core_call("list", {"kind": "Collection", "area_id": area_id, "full": True, "limit": 50})
        subject_table = next(item for item in tables["items"] if item["title"] == "Предметы")
        area_before=core_call("get", {"id": area_id})["record"]
        linked=core_call("update", {"id": area_id, "expected_revision": area_before["revision"],
            "mutation_key":"browser_link_existing_layout", "data":{"workspace_page_id":page_id}})
        assert linked["status"]=="ok", linked
        def refresh_area():
            trigger=page.locator(".header").get_by_role("button",name="Area options",exact=True)
            trigger.click()
            page.get_by_role("group",name="Area options",exact=True).get_by_role("button",name="Refresh workspace",exact=True).click()
            expect(trigger).not_to_have_attribute("aria-busy","true")
        refresh_area()
        expect(page.locator(".area-detail").get_by_role("button", name="Edit area", exact=True)).to_have_count(0)
        expect(page.locator(".area-detail").get_by_text("Study workspace", exact=True)).to_have_count(0)
        page.locator(".header").get_by_role("button", name="Area options", exact=True).click()
        page.get_by_role("group", name="Area options", exact=True).get_by_role("button", name="Edit area", exact=True).click()
        editor = page.get_by_role("dialog", name="Edit areas")
        expect(editor).to_be_visible()
        editor.get_by_label("Title", exact=True).fill("Renamed study workspace")
        editor.get_by_label("Area view", exact=True).select_option("study")
        editor.get_by_label("Subject list", exact=True).select_option(subject_table["id"])
        expect(editor.get_by_label("Workspace page", exact=True)).to_have_count(0)
        expect(editor.get_by_label("Overview layout", exact=True)).to_have_value(page_id)
        editor.get_by_role("button", name="Save changes", exact=True).click()
        expect(editor).to_have_count(0)
        expect(page.locator(".header h1")).to_have_text("Renamed study workspace")
        expect(page.locator(".area-detail .dashboard-text")).to_have_text("Updated through Core")
        expect(page.locator(".study-subject-toggle")).to_be_visible()
        renamed = core_call("update", {
            "id": subject_table["id"], "expected_revision": subject_table["revision"],
            "mutation_key": "browser_rename_subject_table", "title": "Renamed courses",
        })
        assert renamed["status"] == "ok", renamed
        refresh_area()
        expect(page.locator(".study-subject-toggle")).to_be_visible()
        page.screenshot(path=str(output / "adaptive-area-desktop.png"))
        area_record = core_call("get", {"id": area_id})["record"]
        restored = core_call("update", {
            "id": area_id, "expected_revision": area_record["revision"],
            "mutation_key": "browser_restore_area_fixture", "title": "Study",
            "data": {"area_view": None, "subject_collection_id": None, "workspace_page_id": None},
        })
        assert restored["status"] == "ok", restored
        restored_table = core_call("update", {
            "id": subject_table["id"], "expected_revision": renamed["record"]["revision"],
            "mutation_key": "browser_restore_subject_table", "title": subject_table["title"],
        })
        assert restored_table["status"] == "ok", restored_table

        visit("inbox", ".inbox-unified")
        expect(page.locator(".list-summary, .section-count")).to_have_count(0)
        expect(page.locator(".inbox-list > .task-section").first).to_have_attribute("data-section-key", "unsectioned")
        expect(page.locator(".inbox-list").get_by_text("Synthetic capture", exact=True)).to_have_count(0)
        expect(page.locator(".inbox-list").get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(page.get_by_text("Synthetic study task", exact=True)).to_have_count(0)
        apply_view_filter("Synthetic root task")
        expect(page.locator(".inbox-list").get_by_text("Synthetic root task", exact=True)).to_be_visible()
        expect(page.get_by_text("Synthetic capture", exact=True)).to_have_count(0)
        expect(page.get_by_text("Your inbox is clear.", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Add capture", exact=True)).to_have_count(0)
        apply_view_filter("Synthetic capture")
        expect(page.get_by_text("No matching items.", exact=True)).to_be_visible()
        expect(page.locator(".inbox-list").get_by_text("Synthetic capture", exact=True)).to_have_count(0)
        expect(page.get_by_text("Synthetic root task", exact=True)).to_have_count(0)
        expect(page.get_by_text("Your inbox is clear.", exact=True)).to_have_count(0)
        apply_view_filter("not a real inbox item")
        expect(page.get_by_text("No matching items.", exact=True)).to_be_visible()
        expect(page.get_by_text("Your inbox is clear.", exact=True)).to_have_count(0)
        apply_view_filter("")
        page.screenshot(path=str(output / "inbox-desktop.png"))
        visit("collections", ".collection-grid")
        page.get_by_role("button", name="Synthetic courses", exact=False).click()
        expect(page.get_by_text("<img src=x onerror=alert(1)>", exact=True)).to_be_visible()
        expect(page.locator(".records-table img")).to_have_count(0)

        # The agenda is bounded for readability; the seven days stay vertically stacked.
        for width in (1366, 1920, 3440):
            page.set_viewport_size({"width": width, "height": 1000})
            visit("week", ".week-view")
            assert_week_agenda(page)
            assert page.locator(".main-scroll-week").evaluate("el=>el.getBoundingClientRect().width<=1201")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            if width == 3440:
                toggle_unscheduled(page)
                page.get_by_label("Unscheduled panel width").fill("340")
                expect(page.locator(".week-unscheduled")).to_have_css("width", "340px")
                page.screenshot(path=str(output / "week-ultrawide.png"))
                visit("calendar", ".calendar-view")
                assert page.locator(".calendar-agenda").evaluate("el => el.getBoundingClientRect().left >= document.querySelector('.month-grid').getBoundingClientRect().right")
                page.screenshot(path=str(output / "calendar-ultrawide.png"))

        for width in (360, 390, 430):
            page.set_viewport_size({"width": width, "height": 844})
            visit("page:" + page_id, ".dashboard-page")
            expect(dashboard.locator(".dashboard-text")).to_have_text("Updated through Core")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            if width == 390:
                page.screenshot(path=str(output / "dashboard-mobile.png"))
                dashboard.get_by_role("button", name="Edit page", exact=True).click()
                editor = page.get_by_role("dialog", name="Edit page")
                expect(editor).to_be_visible()
                expect(editor).to_have_attribute("aria-modal", "true")
                editor.get_by_role("button", name="+ Metric", exact=True).click()
                editor.get_by_label("Block title", exact=True).fill("Mobile draft")
                editor.get_by_role("button", name="Preview", exact=True).click()
                expect(editor.locator(".builder-preview .dashboard-metric strong")).to_be_visible()
                assert editor.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                page.screenshot(path=str(output / "workspace-builder-mobile.png"))
                editor.get_by_role("button", name="Cancel", exact=True).click()
                expect(editor).to_have_count(0)
                expect(dashboard.locator(".dashboard-block")).to_have_count(1)
            visit("home", ".overview-greeting")
            expect(page.locator(".mobile-nav")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            nav = page.locator(".mobile-nav")
            expect(nav.get_by_role("button", name="Browse")).to_be_visible()
            nav.get_by_role("button", name="Browse").click()
            browse = page.locator(".browse-page")
            expect(browse).to_be_visible()
            expect(nav.get_by_role("button",name="Browse")).to_have_attribute("aria-current","page")
            assert page.url.endswith("#browse")
            assert browse.evaluate("el=>el.closest('main') && !el.closest('[role=dialog]')")
            page.keyboard.press("Escape")
            expect(browse).to_be_visible()
            page.go_back()
            expect(page.locator(".overview-greeting")).to_be_visible()
            expect(browse).to_have_count(0)
            page.go_forward()
            expect(browse).to_be_visible()
            from browse_cards_acceptance import assert_browse_cards
            assert_browse_cards(page)
            if width==390:
                from browse_cards_acceptance import assert_browse_creation, assert_browse_persistence
                assert_browse_creation(page)
                assert_browse_persistence(page)
                page.screenshot(path=str(output / "browse-mobile.png"))
            browse.get_by_role("button", name="Calendar", exact=True).click()
            expect(page.locator(".calendar-view")).to_be_visible()
            expect(browse).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            assert page.evaluate("""() => {
                const grid = document.querySelector('.month-grid');
                return getComputedStyle(grid).gridTemplateColumns.split(' ').length === 7
                    && grid.scrollWidth <= grid.clientWidth + 1;
            }""")
            page.locator(".month-day.current .calendar-day-select").click()
            expect(page.locator(".calendar-agenda").get_by_text("Synthetic calendar event", exact=True)).to_be_visible()
            if width == 390:
                page.screenshot(path=str(output / "calendar-mobile.png"))
                calendar = page.locator(".calendar-view")
                calendar.get_by_role("group", name="Calendar period").get_by_role("button", name="Day", exact=True).click()
                expect(calendar.locator(".timeline-head .timeline-day-heading")).to_have_count(1)
                assert calendar.locator(".calendar-timeline-scroll").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                page.screenshot(path=str(output / "calendar-day-mobile.png"))
                calendar.get_by_role("group", name="Calendar period").get_by_role("button", name="Week", exact=True).click()
                expect(calendar.locator(".timeline-head .timeline-day-heading")).to_have_count(7)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
                page.screenshot(path=str(output / "calendar-week-mobile.png"))
            nav.get_by_role("button", name="Today", exact=True).click()
            expect(page.locator(".today-page")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            nav.get_by_role("button", name="Week", exact=True).click()
            expect(page.locator(".week-view-day")).to_have_count(7)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            assert page.evaluate("""() => [...document.querySelectorAll('.mobile-nav button')]
                .every(button => button.getBoundingClientRect().height >= 44)""")
            assert_week_agenda(page)
            if width == 390:
                page.screenshot(path=str(output / "week-mobile.png"))
                expect(page.get_by_role("group", name="Week layout")).to_have_count(0)
                header=page.locator(".header")
                week_range=header.locator("[data-week-range]")
                start_label=week_range.inner_text()
                original_days=page.locator(".week-view-day time").evaluate_all("nodes=>nodes.map(n=>n.dateTime)")
                header.get_by_role("button",name="Next week",exact=True).click()
                expect(week_range).not_to_have_text(start_label)
                expect(page.locator(".week-view-day:visible")).to_have_count(7)
                assert page.locator(".week-view-day time").first.get_attribute("datetime") > original_days[-1]
                header.get_by_role("button",name="Previous week",exact=True).click()
                expect(week_range).to_have_text(start_label)
                header.get_by_role("button",name="Previous week",exact=True).click()
                expect(week_range).not_to_have_text(start_label)
                return_week=header.get_by_role("button",name=week_range.inner_text(),exact=True)
                expect(return_week).to_have_accessible_description("Return to this week")
                return_week.click()
                expect(week_range).to_have_text(start_label)
                assert page.locator(".week-view-day time").evaluate_all("nodes=>nodes.map(n=>n.dateTime)")==original_days
                from week_swipe_acceptance import assert_week_swipe
                assert_week_swipe(page)
                page.locator(".week-day-jump button").last.click()
                expect(page.locator(".week-view-day:visible")).to_have_count(7)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

        # Short phone viewport: use real controls instead of visual-only media assertions.
        page.set_viewport_size({"width": 360, "height": 640})
        visit("today", ".today-page")
        expect(page.get_by_role("button", name="Page options", exact=True)).to_be_visible()
        filter_dialog, mobile_filter=open_view_filter()
        expect(mobile_filter).to_be_focused()
        expect(mobile_filter).to_have_css("outline-style", "none")
        expect(filter_dialog.locator(".workspace-search-field")).to_have_css("border-color", "rgb(146, 146, 155)")
        mobile_filter.fill("no matching task")
        filter_dialog.get_by_role("button",name="Apply filter",exact=True).click()
        expect(page.locator(".today-page").get_by_text("No matching tasks.", exact=True)).to_be_visible()
        page.get_by_role("button",name="Clear view filter",exact=True).click()
        expect(mobile_filter).not_to_be_visible()
        expect(page.get_by_role("button",name="Clear view filter",exact=True)).to_have_count(0)
        mobile_nav = page.locator(".mobile-nav")
        page.get_by_role("button", name="Page options", exact=True).click()
        page.get_by_role("button",name="Add record",exact=True).click()
        page.get_by_role("dialog", name="Add record").get_by_text("Task", exact=True).click()
        sheet = page.get_by_role("dialog", name="Create task")
        expect(sheet).to_be_visible()
        expect(sheet).to_have_attribute("aria-modal", "true")
        assert page.evaluate("document.querySelector('.app-shell > main').inert")
        sheet.get_by_role("textbox", name="Task name").fill("Mobile acceptance task")
        expect(sheet.get_by_role("button", name="More properties", exact=True)).to_have_count(0)
        for option in ("Deadline", "Scheduled", "Labels"):
            sheet.get_by_role("button", name=option, exact=True).click()
            panel = sheet.locator(".quick-add-popover")
            expect(panel).to_be_visible()
            assert panel.evaluate("""el => {
                const r = el.getBoundingClientRect();
                return r.left >= 0 && r.right <= innerWidth + 1;
            }""")
            panel.get_by_role("button", name="Done" if option in ("Deadline", "Scheduled") else "Close " + option + " options", exact=True).click()
            expect(panel).to_have_count(0)
        sheet.get_by_role("button", name="Description", exact=True).click()
        description = sheet.get_by_role("textbox", name="Description", exact=True)
        expect(description).to_be_visible()
        assert description.evaluate("el => el.getBoundingClientRect().right <= innerWidth + 1")
        # Global create menu Task from Today should already have the planned date.
        expect(sheet.get_by_role("button", name="Scheduled", exact=True)).to_have_class(__import__("re").compile(r"has-value"))
        page.screenshot(path=str(output / "task-editor-mobile.png"))
        sheet.get_by_role("button", name="Add task", exact=True).click()
        expect(sheet).to_have_count(0)
        expect(page.locator(".today-page").get_by_text("Mobile acceptance task", exact=True)).to_be_visible()
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")
        mobile_nav.get_by_role("button", name="Browse").click()
        browse = page.locator(".browse-page")
        expect(browse).to_be_visible()
        expect(browse.get_by_role("button",name="Add record",exact=True)).to_have_count(0)
        expect(page.locator(".header .mobile-add")).to_have_count(0)
        expect(page.get_by_role("dialog",name="Add record",exact=True)).to_have_count(0)
        expect(browse.locator("select")).to_have_count(0)
        mobile_nav.get_by_role("button",name="Browse",exact=True).click()
        expect(browse).to_be_visible()
        page.get_by_role("button",name="Page options",exact=True).click()
        page.get_by_role("button",name="Add record",exact=True).click()
        add_record = page.get_by_role("dialog", name="Add record")
        expect(add_record).to_be_visible()
        add_record.get_by_role("button", name="Close", exact=True).click()
        expect(add_record).to_have_count(0)
        assert page.evaluate("!document.documentElement.classList.contains('mobile-sheet-open')")
        visit("week", ".week-view")
        expect(page.locator(".week-day-jump button")).to_have_count(7)
        page.locator(".week-day-jump button").last.click()
        assert page.evaluate("document.querySelector('.week-view-day:last-child').getBoundingClientRect().top < innerHeight")
        visit("collections", ".collection-grid")
        page.get_by_role("button", name="Synthetic courses", exact=False).click()
        expect(page.locator(".collection-field-label").first).to_be_visible()
        assert page.evaluate("""() => [...document.querySelectorAll('.collection-field')].every(field => {
            const label = field.firstElementChild.getBoundingClientRect();
            const value = field.lastElementChild.getBoundingClientRect();
            return Math.abs(label.top - value.top) <= 8 && value.left > label.left;
        })""")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=str(output / "collection-mobile.png"))

        page.set_viewport_size({"width": 390, "height": 844})
        visit("home", ".overview-greeting")
        expect(page.locator(".mobile-nav")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=str(output / "overview-mobile.png"))
        page.emulate_media(reduced_motion="reduce")
        assert page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
        assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--motion-normal').trim() === '0ms'")
        # UX 2.4 stage I: independently exercise the global create menu and section
        # interaction on desktop and a real touch-emulated browser context.
        desktop_page = page
        for touch in (False, True):
            device = "touch" if touch else "desktop"
            if touch:
                page = browser.new_page(viewport={"width": 390, "height": 844},
                    is_mobile=True, has_touch=True, device_scale_factor=3)
                observe_page(page)
                assert page.evaluate("matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0")
            else:
                page = desktop_page
                page.set_viewport_size({"width": 1360, "height": 900})
                page.emulate_media(reduced_motion="no-preference")
            def activate(locator):
                locator.tap() if touch else locator.click()
            visit("inbox", ".inbox-unified")
            primary = page.locator(".mobile-nav" if touch else ".sidebar")
            activate(primary.get_by_role("button", name="Today", exact=True))
            expect(page.locator(".today-page")).to_be_visible()
            activate(primary.get_by_role("button", name="Week", exact=True))
            expect(page.locator(".week-view")).to_be_visible()
            page.go_back()
            expect(page.locator(".today-page")).to_be_visible()
            page.go_back()
            expect(page.locator(".inbox-unified")).to_be_visible()
            page.go_forward()
            expect(page.locator(".today-page")).to_be_visible()
            page.go_forward()
            expect(page.locator(".week-view")).to_be_visible()
            visit("inbox", ".inbox-unified")
            print("PASS UX24 NAV-001 primary navigation and history " + device)

            for legacy in ("integrations","automations"):
                visit(legacy, ".data-view")
                expect(page.locator(".header h1")).to_have_text(legacy.title())
            # Reach each top-level page using its ordinary navigation surface.
            for route, label, selector, more in (
                ("calendar", "Calendar", ".calendar-view", False),
                ("home", "Overview", ".overview-greeting", False),
                ("tasks", "Filters & Labels", ".task-list-view", False),
                ("journal", "Notes", ".journal-list", False),
                ("archive", "Archive", ".archive-page", True),
                ("completed", "Completed", 'section[aria-label="Completed tasks"]', True),
                ("activity", "Activity", 'section[aria-label="Recent changes"]', True),
                ("finance", "Finance", ".data-view", False),
                ("habits", "Habits", ".habits", False),
            ):
                if touch:
                    activate(primary.get_by_role("button", name="Browse", exact=True))
                    surface = page.locator(".browse-page")
                elif more:
                    activate(primary.get_by_role("button", name="More", exact=True))
                    surface = primary.locator(".sidebar-more")
                else:
                    surface = primary
                for retired in ("Pages", "Collections"):
                    expect(surface.get_by_role("button", name=retired, exact=True)).to_have_count(0)
                activate(surface.get_by_role("button", name=label, exact=True))
                if route=="journal":
                    expect(page.locator(".journal-list header")).to_contain_text(label)
                    expect(page.locator(".app-shell")).to_have_class("app-shell is-notes-workspace")
                else:
                    expect(page.locator(".header h1")).to_have_text(label)
                expect(page.locator(selector).first).to_be_visible()
                expect(page.get_by_text("Workspace unavailable", exact=True)).to_have_count(0)
                assert page.url.endswith("#" + route)
                if route=="journal":
                    page.get_by_role("button",name="Exit notes",exact=True).click()
                    expect(primary).to_be_visible()
            if touch:
                activate(primary.get_by_role("button", name="Browse", exact=True))
                browse = page.locator(".browse-page")
                expect(browse.get_by_role("link", name="Telegram settings", exact=True)).to_have_attribute("href", "/admin")
                expect(primary.get_by_role("button",name="Browse",exact=True)).to_have_attribute("aria-current","page")
                page.reload()
                expect(browse).to_be_visible()
                expect(page.locator(".header h1")).to_have_text("Browse")
                assert not page.locator(".mobile-browse-backdrop").count()
                page.keyboard.press("Escape")
                expect(browse).to_be_visible()
                page.set_viewport_size({"width":844,"height":390})
                expect(page.locator(".sidebar")).to_be_visible()
                expect(browse).to_be_visible()
                assert page.evaluate("!document.querySelector('.app-shell > main').inert")
                page.set_viewport_size({"width":390,"height":844})
                expect(primary).to_be_visible()
                expect(browse).to_be_visible()
                activate(primary.get_by_role("button",name="Inbox",exact=True))
                expect(page.locator(".inbox-unified")).to_be_visible()
                expect(browse).to_have_count(0)
                print("PASS UX24 NAV-013 Browse route, reload and breakpoint rotation touch")
            else:
                activate(primary.get_by_role("button", name="More", exact=True))
                expect(primary.get_by_role("link", name="Telegram settings", exact=True)).to_have_attribute("href", "/admin")
                activate(primary.get_by_role("button", name="More", exact=True))
            visit("inbox", ".inbox-unified")
            print("PASS UX24 NAV-002, NAV-003 reachable navigation " + device)
            global_add = page.locator(".header .action-menu-trigger")
            def open_add():
                activate(global_add)
                activate(page.get_by_role("button",name="Add record",exact=True))
            create_menu = page.get_by_role("dialog", name="Add record", exact=True)
            original_route = page.url
            create_requests = []
            def record_create_request(request):
                if request.url.endswith("/api/lifeos/v1/create"):
                    create_requests.append(request)
            page.on("request", record_create_request)
            for option, dialog_name in (
                ("Task", "Create task"), ("Event", "Create events"),
                ("Note", "Create note"), ("Project", "Create projects"),
                ("Expense", "Create expenses"),
                ("Income", "Create income"), ("Area", "Create areas"),
            ):
                open_add()
                expect(create_menu).to_be_visible()
                expect(create_menu).to_have_attribute("aria-modal", "true")
                expect(create_menu.get_by_text("Goal", exact=True)).to_have_count(0)
                for retired in ("Collection", "Page"):
                    expect(create_menu.get_by_text(retired, exact=True)).to_have_count(0)
                activate(create_menu.get_by_text(option, exact=True))
                editor = page.get_by_role("dialog", name=dialog_name, exact=True)
                expect(editor).to_be_visible()
                expect(create_menu).to_have_count(0)
                required = {
                    "Event": ("Start",),
                    "Note": ("Date",),
                    "Expense": ("Amount", "Currency", "Date"),
                    "Income": ("Amount", "Currency", "Date"),
                }.get(option, ())
                for field in required:
                    expect(editor.get_by_label(field, exact=False).first).to_be_visible()
                activate(editor.get_by_role("button", name="Close quick add" if option == "Task" and touch else "Cancel", exact=True))
                expect(editor).to_have_count(0)
                assert page.url == original_route
                assert page.evaluate("!document.querySelector('.app-shell > main').inert")
            assert not create_requests, "Canceling editors unexpectedly sent creates"
            page.remove_listener("request", record_create_request)
            print("PASS UX24 CREATE-001..012 menu reachability/cancel " + device)
            open_add()
            first_control = create_menu.get_by_role("button").first
            last_control = create_menu.get_by_role("button").last
            expect(first_control).to_be_focused()
            page.keyboard.press("Shift+Tab")
            expect(last_control).to_be_focused()
            page.keyboard.press("Tab")
            expect(first_control).to_be_focused()
            page.keyboard.press("Escape")
            expect(create_menu).to_have_count(0)
            expect(global_add).to_be_focused()
            print("PASS UX24 SHEET-003 global menu focus trap and return " + device)

            # Rapid repeat gesture at the original button position must not
            # close the menu or select a different item from the new overlay.
            activate(global_add)
            point = page.get_by_role("button",name="Add record",exact=True).bounding_box()
            x, y = point["x"] + point["width"]/2, point["y"] + point["height"]/2
            page.on("request", record_create_request)
            if touch:
                page.touchscreen.tap(x, y)
                page.touchscreen.tap(x, y)
            else:
                page.mouse.dblclick(x, y, delay=20)
            expect(create_menu).to_have_count(1)
            expect(create_menu).to_be_visible()
            expect(page.locator(".editor-modal, .task-editor[role=dialog]")).to_have_count(0)
            assert not create_requests
            page.keyboard.press("Escape")
            expect(create_menu).to_have_count(0)
            page.remove_listener("request", record_create_request)
            print("PASS UX24 CREATE-020 repeated global opener " + device)

            # Task drafts survive explicit close; generic form cancellation
            # discards unsaved fields. Neither action writes to Core.
            open_add()
            activate(create_menu.get_by_text("Task", exact=True))
            task_draft = page.get_by_role("dialog", name="Create task", exact=True)
            task_name = task_draft.get_by_role("textbox", name="Task name", exact=True)
            expect(task_name).to_be_focused()
            task_name.fill("Unsaved scoped draft " + device)
            task_name.dispatch_event("keydown", {"key":"Enter","isComposing":True})
            expect(task_draft).to_be_visible()
            page.keyboard.press("Escape")
            expect(task_draft).to_have_count(0)
            open_add()
            activate(create_menu.get_by_text("Task", exact=True))
            expect(task_name).to_have_value("")
            page.keyboard.press("Escape")
            activate(global_add)
            activate(page.get_by_role("button",name="Task drafts",exact=True))
            activate(page.get_by_role("dialog",name="Task drafts").get_by_role("button",name="Unsaved scoped draft "+device,exact=True))
            expect(task_name).to_have_value("Unsaved scoped draft " + device)
            if touch:
                page.set_viewport_size({"width":360,"height":640})
                expect(task_name).to_be_focused()
                task_draft.get_by_role("button", name="Description", exact=True).tap()
                description = task_draft.get_by_role("textbox", name="Description", exact=True)
                description.fill("Long draft on short screen")
                expect(description).to_be_focused()
                page.set_viewport_size({"width":360,"height":400})
                save = task_draft.get_by_role("button", name="Add task", exact=True)
                # The compact composer keeps the action visible without
                # scrolling it into view programmatically.
                expect(save).to_be_in_viewport(ratio=0.99)
                assert save.evaluate("""el => {
                    const r = el.getBoundingClientRect(), v = visualViewport;
                    return r.top >= v.offsetTop - 1 &&
                        r.bottom <= v.offsetTop + v.height + 1;
                }""")
                expect(description).to_have_value("Long draft on short screen")
                expect(task_name).to_have_value("Unsaved scoped draft " + device)
                description.fill("")
                page.set_viewport_size({"width":390,"height":844})
                print("PASS UX24 SHEET-004/005 short touch viewport and focused resize")
            task_name.fill("")
            activate(task_draft.get_by_role("button", name="Close quick add" if touch else "Cancel", exact=True))
            expect(task_draft).to_have_count(0)
            open_add()
            activate(create_menu.get_by_text("Project", exact=True))
            generic = page.get_by_role("dialog", name="Create projects", exact=True)
            generic.get_by_label("Title", exact=True).fill("Discard this project draft " + device)
            activate(generic.get_by_role("button", name="Cancel", exact=True))
            open_add()
            activate(create_menu.get_by_text("Project", exact=True))
            expect(generic.get_by_label("Title", exact=True)).to_have_value("")
            activate(generic.get_by_role("button", name="Cancel", exact=True))
            expect(generic).to_have_count(0)
            print("PASS UX24 SHEET-002/009/010 task close, synthetic IME and draft policy " + device)


            # History navigation dismisses transient menus, but retains actual drafts.
            activate(primary.get_by_role("button", name="Today", exact=True))
            expect(page.locator(".today-page")).to_be_visible()
            open_add()
            expect(create_menu).to_be_visible()
            page.go_back()
            expect(page.locator(".inbox-unified")).to_be_visible()
            expect(create_menu).to_have_count(0)
            assert page.evaluate("!document.querySelector('.app-shell > main').inert")
            page.go_forward()
            expect(page.locator(".today-page")).to_be_visible()
            open_add()
            activate(create_menu.get_by_text("Project", exact=True))
            draft = page.get_by_role("dialog", name="Create projects", exact=True)
            title_field = draft.get_by_label("Title", exact=True)
            expect(title_field).to_be_focused()
            title_field.fill("Unsaved history draft")
            # An IME Enter must not send a create.
            title_field.dispatch_event("keydown", {"key": "Enter", "isComposing": True})
            expect(draft).to_be_visible()
            page.keyboard.press("Shift+Tab")
            expect(draft.get_by_role("button", name="Close", exact=True)).to_be_focused()
            page.keyboard.press("Shift+Tab")
            expect(draft.get_by_role("button", name="Create", exact=True)).to_be_focused()
            page.keyboard.press("Tab")
            expect(draft.get_by_role("button", name="Close", exact=True)).to_be_focused()
            page.go_back()
            expect(page.locator(".inbox-unified")).to_be_visible()
            expect(title_field).to_have_value("Unsaved history draft")
            assert page.evaluate("document.querySelector('.app-shell > main').inert")
            activate(draft.get_by_role("button", name="Cancel", exact=True))
            expect(draft).to_have_count(0)
            assert page.evaluate("!document.querySelector('.app-shell > main').inert")
            assert not any(row["title"] == "Unsaved history draft" for row in core_call("list", {"kind": "Project", "full": True, "limit": 50})["items"])
            print("PASS UX24 NAV-014, SHEET-001, SHEET-009 generic editor/history/IME " + device)
            if touch:
                open_add()
                activate(create_menu.get_by_text("Project", exact=True))
                rotating = page.get_by_role("dialog", name="Create projects", exact=True)
                name_field = rotating.get_by_label("Title", exact=True)
                name_field.fill("Unsaved rotation draft")
                name_field.focus()
                page.set_viewport_size({"width": 844, "height": 390})
                expect(rotating).to_be_visible()
                expect(name_field).to_have_value("Unsaved rotation draft")
                expect(name_field).to_be_focused()
                page.set_viewport_size({"width": 390, "height": 844})
                expect(name_field).to_have_value("Unsaved rotation draft")
                expect(name_field).to_be_focused()
                activate(rotating.get_by_role("button", name="Cancel", exact=True))
                expect(rotating).to_have_count(0)
                assert page.evaluate("!document.querySelector('.app-shell > main').inert")
                print("PASS UX24 SHEET-012 generic editor draft and focus through rotation touch")

                open_add()
                activate(create_menu.get_by_text("Task", exact=True))
                rotating_task = page.get_by_role("dialog", name="Create task", exact=True)
                task_name = rotating_task.locator("#task-editor-title")
                task_name.fill("Unsaved rotating task")
                activate(rotating_task.get_by_role("button", name="Deadline", exact=True))
                option = rotating_task.locator(".quick-add-popover-date")
                expect(option).to_be_visible()
                assert option.evaluate("el => !el.hasAttribute('popover')")
                page.set_viewport_size({"width": 844, "height": 390})
                expect(option).to_be_visible()
                # The open compact editor retains its presentation and draft during rotation.
                expect(option).not_to_have_attribute("popover", "manual")
                expect(task_name).to_have_value("Unsaved rotating task")
                page.set_viewport_size({"width": 390, "height": 844})
                expect(option).to_be_visible()
                expect(option).not_to_have_attribute("popover", "manual")
                expect(task_name).to_have_value("Unsaved rotating task")
                assert option.evaluate("el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }")
                activate(option.get_by_role("button", name="Done", exact=True))
                task_name.fill("")
                activate(rotating_task.get_by_role("button", name="Close quick add", exact=True))
                expect(rotating_task).to_have_count(0)
                assert page.evaluate("!document.querySelector('.app-shell > main').inert")
                print("PASS UX24 SHEET-012 task editor and deadline panel rotation touch")

            # Older records without an area must remain discoverable and restorable.
            goal_title = "UX24 " + device + " independent goal"
            goal_record = core_call("create", {"kind":"Goal", "title":goal_title,
                "data":{}, "mutation_key":"legacy_goal_" + device})["record"]
            assert not goal_record.get("area_id")
            page.reload()
            expect(page.locator(".inbox-unified")).to_be_visible()
            def open_independent_goal():
                if touch:
                    activate(page.locator(".mobile-nav").get_by_role("button", name="Browse", exact=True))
                    browse = page.locator(".browse-page")
                    expect(browse).to_be_visible()
                    expect(browse.get_by_role("button",name="Goals",exact=True)).to_have_count(0)
                    expect(browse.get_by_role("button",name=goal_title,exact=True)).to_have_count(0)
                    activate(page.get_by_role("button", name="Search workspace", exact=True))
                    palette = page.get_by_role("dialog", name="Command palette", exact=True)
                    palette.get_by_role("textbox", name="Search all records", exact=True).fill(goal_title)
                    activate(palette.locator(".command-result").filter(has_text=goal_title))
                    expect(browse).to_have_count(0)
                else:
                    sidebar = page.locator(".sidebar")
                    goals = sidebar.get_by_role("button", name="Goals", exact=True)
                    if goals.get_attribute("aria-expanded") != "true":
                        activate(goals)
                    activate(sidebar.get_by_role("button", name=goal_title, exact=True))
                expect(page.locator(".header h1")).to_have_text(goal_title)
                expect(page.locator(".goal-page")).to_be_visible()
            open_independent_goal()
            pin = page.get_by_role("button", name="Pin to Favorites", exact=True)
            activate(page.get_by_role("button", name="Page options", exact=True))
            activate(pin)
            unpin = page.get_by_role("button", name="Remove from Favorites", exact=True)
            activate(page.get_by_role("button", name="Page options", exact=True))
            expect(unpin).to_be_enabled()
            page.keyboard.press("Escape")
            pinned = core_call("get", {"id": goal_record["id"]})["record"]
            assert pinned["data"]["favorite"] is True
            activate(primary.get_by_role("button", name="Inbox", exact=True))
            expect(page.locator(".inbox-unified")).to_be_visible()
            if touch:
                activate(primary.get_by_role("button", name="Favorites", exact=True))
                favorite = page.get_by_role("region", name="Favorites", exact=True)
            else:
                favorite = primary.locator(".sidebar-group").filter(has_text="Favorites")
            activate(favorite.get_by_role("button", name=goal_title, exact=True))
            expect(page.locator(".goal-page")).to_be_visible()
            activate(page.get_by_role("button", name="Page options", exact=True))
            activate(unpin)
            activate(page.get_by_role("button", name="Page options", exact=True))
            expect(pin).to_be_enabled()
            page.keyboard.press("Escape")
            goal_record = core_call("get", {"id": goal_record["id"]})["record"]
            assert goal_record["data"]["favorite"] is False
            print("PASS UX24 NAV-007 goal favorite pin, discover, unpin " + device)
            page.reload()
            expect(page.locator(".goal-page")).to_be_visible()
            nav = page.locator(".mobile-nav" if touch else ".sidebar")
            activate(nav.get_by_role("button", name="Inbox", exact=True))
            expect(page.locator(".inbox-unified")).to_be_visible()
            open_independent_goal()
            assert core_call("get", {"id": goal_record["id"]})["record"] == goal_record
            assert core_call("archive", {"id": goal_record["id"], "expected_revision": goal_record["revision"],
                "mutation_key": "ux24_cleanup_" + goal_record["id"]})["status"] == "ok"
            # A confirmed archived record must invalidate the visible cached detail.
            activate(page.get_by_role("button", name="Page options", exact=True))
            activate(page.get_by_role("button", name="Refresh workspace", exact=True))
            expect(page.get_by_role("heading", name="Workspace unavailable", exact=True)).to_be_visible()
            expect(page.locator(".goal-page")).to_have_count(0)
            open_add()
            expect(create_menu).to_have_count(0)
            page.reload()
            expect(page.get_by_role("heading", name="Workspace unavailable", exact=True)).to_be_visible()
            visit("inbox", ".inbox-unified")
            print("PASS UX24 NAV-009 archived goal recovery " + device)
            print("PASS UX24 NAV-017 independent goal creation, discovery and reload " + device)

            # Create an actual project through the global plus; discover it
            # through the ordinary navigation, not by opening its URL directly.
            project_title = "UX24 " + device + " project"
            open_add()
            activate(create_menu.get_by_text("Project", exact=True))
            editor = page.get_by_role("dialog", name="Create projects", exact=True)
            editor.get_by_label("Title", exact=True).fill(project_title)
            project_requests = []
            if touch:
                def lose_project_receipt(route):
                    args = route.request.post_data_json
                    if args.get("kind") != "Project" or args.get("title") != project_title:
                        route.continue_()
                        return
                    project_requests.append(args)
                    if len(project_requests) == 1:
                        result = route.fetch().json()
                        assert result["status"] == "ok", result
                        route.fulfill(status=200, json={"unexpected": True})
                    else:
                        route.continue_()
                page.route("**/api/lifeos/v1/create", lose_project_receipt)
            activate(editor.get_by_role("button", name="Create", exact=True))
            if touch:
                retry = editor.get_by_role("button", name="Retry request", exact=True)
                expect(retry).to_be_focused()
                expect(editor.get_by_label("Title", exact=True)).to_be_disabled()
                expect(editor.get_by_label("Area", exact=True)).to_be_disabled()
                expect(editor.get_by_role("button", name="Cancel", exact=True)).to_be_disabled()
                expect(editor.get_by_role("button", name="Close", exact=True)).to_be_disabled()
                activate(retry)
                expect(editor).to_have_count(0)
                assert len(project_requests) == 2 and project_requests[0] == project_requests[1], project_requests
                page.unroute("**/api/lifeos/v1/create", lose_project_receipt)
                print("PASS UX24 generic create retry locks draft and reuses request touch")
            expect(editor).to_have_count(0)
            project_record = next(row for row in core_call("list", {"kind": "Project", "full": True, "limit": 50})["items"] if row["title"] == project_title)
            if touch:
                activate(page.locator(".mobile-nav").get_by_role("button", name="Browse", exact=True))
                browse = page.locator(".browse-page")
                expect(browse.get_by_role("button",name="Projects",exact=True)).to_have_attribute("aria-expanded","true")
                activate(browse.get_by_role("button", name=project_title, exact=True))
                expect(browse).to_have_count(0)
            else:
                sidebar = page.locator(".sidebar")
                projects = sidebar.get_by_role("button", name="Projects", exact=True)
                if projects.get_attribute("aria-expanded") != "true":
                    activate(projects)
                activate(sidebar.get_by_role("button", name=project_title, exact=True))
            expect(page.locator(".header h1")).to_have_text(project_title)
            expect(page.locator(".project-view")).to_be_visible()
            print("PASS UX24 CREATE-004, NAV-004 project persistence and discovery " + device)

            def project_option(action, group=None):
                header=page.locator("header.header")
                activate(header.get_by_role("button",name="Project options",exact=True))
                menu=page.get_by_role("group",name="Project options",exact=True)
                if group:
                    activate(menu.get_by_role("button",name=group,exact=True))
                    menu=page.get_by_role("group",name=group,exact=True)
                activate(menu.get_by_role("button",name=action,exact=True))

            # The rename editor belongs to its section, including in a long list.
            fixtures = []
            for index in range(12):
                fixtures.append(core_call("create", {"kind":"Task","title":"UX24 filler " + device + " " + str(index),
                    "project_id":project_record["id"], "mutation_key":"ux24_filler_" + device + "_" + str(index),
                    "data": {"status":"todo"}})["record"])
            project_option("Refresh workspace")
            expect(page.get_by_text("UX24 filler " + device + " 11", exact=True)).to_be_visible()
            section_title = "UX24 " + device + " section"
            expect(page.locator(".add-section-inline")).to_have_count(0)
            project_option("Add section")
            form = page.get_by_role("form", name="Create section", exact=True)
            form.get_by_label("Section name", exact=True).fill(section_title)
            activate(form.get_by_role("button", name="Save", exact=True))
            expect(form).to_have_count(0)
            section_record = next(row for row in core_call("list", {"kind":"Section","full":True,"limit":50})["items"] if row["title"] == section_title)
            assert section_record["data"]["scope_id"] == project_record["id"]
            lane = page.locator('.task-section[data-section-key="' + section_record["id"] + '"]')
            expect(lane).to_be_visible()
            section_add = lane.get_by_role("button", name="Add task", exact=True)
            expect(section_add).to_have_accessible_description(section_title)
            activate(section_add)
            composer = page.get_by_role("dialog", name="Create task", exact=True) if touch else lane.get_by_role("form", name="Quick add task", exact=True)
            task_title = "UX24 " + device + " linked task"
            composer.get_by_role("textbox", name="Task name").fill(task_title)
            activate(composer.get_by_role("button", name="Add task", exact=True))
            expect(composer).to_have_count(0)
            task = next(row for row in core_call("list", {"kind":"Task","project_id":project_record["id"],"full":True,"limit":50})["items"] if row["title"] == task_title)
            assert task["project_id"] == project_record["id"] and task["data"]["section_id"] == section_record["id"]
            page.goto(url + "/lifeos#project:" + task["id"])
            expect(page.get_by_role("heading", name="Workspace unavailable", exact=True)).to_be_visible()
            expect(page.locator(".project-view")).to_have_count(0)
            missing_id = "los_" + "0" * 32
            error_count = len(errors)
            with page.expect_response(lambda response: response.url == url + "/api/lifeos/v1/get" and response.request.post_data_json.get("id") == missing_id) as missing_response:
                page.goto(url + "/lifeos#project:" + missing_id)
            assert missing_response.value.status == 404
            expect(page.get_by_text("NOT_FOUND", exact=True)).to_be_visible()
            assert errors[error_count:] == ["Failed to load resource: the server responded with a status of 404 (Not Found)"], errors
            del errors[error_count:]
            visit("unknown-route", ".overview-greeting")
            expect(page.locator(".header h1")).to_have_text("Overview")
            visit("project:" + project_record["id"], ".project-view")
            expect(lane.get_by_text(task_title, exact=True)).to_be_visible()
            print("PASS UX24 NAV-009 invalid, missing and wrong-kind route recovery " + device)
            trigger = lane.get_by_role("button", name="Actions for section " + section_title, exact=True)
            trigger.scroll_into_view_if_needed()
            # Test portal fallback on touch as well as native top-layer placement.
            if touch:
                page.evaluate("window.__originalPopover = HTMLElement.prototype.showPopover; HTMLElement.prototype.showPopover = undefined")
            activate(trigger)
            menu = page.get_by_role("group", name="Actions for section " + section_title, exact=True)
            expect(menu).to_be_visible()
            assert menu.evaluate("""el => {
                const r = el.getBoundingClientRect(), v = visualViewport;
                return r.left >= v.offsetLeft - 1 && r.top >= v.offsetTop - 1 &&
                  r.right <= v.offsetLeft + v.width + 1 && r.bottom <= v.offsetTop + v.height + 1;
            }""")
            rename_action = menu.get_by_role("button", name="Rename section", exact=True)
            expect(rename_action).to_be_focused()
            expect(menu.get_by_role("button", name="Move up", exact=True)).to_be_disabled()
            expect(menu.get_by_role("button", name="Move down", exact=True)).to_be_disabled()
            archive_action = menu.get_by_role("button", name="Archive section", exact=True)
            expect(archive_action).to_be_enabled()
            for key, target in (("End", archive_action), ("ArrowDown", rename_action),
                                ("ArrowUp", archive_action), ("Home", rename_action)):
                page.keyboard.press(key)
                expect(target).to_be_focused()
            page.keyboard.press("Tab")
            expect(menu).to_have_count(0)
            activate(trigger)
            expect(menu).to_be_visible()
            page.screenshot(path=str(output / ("ux24-menu-" + device + ".png")))
            activate(rename_action)
            form = page.get_by_role("dialog", name="Rename section", exact=True) if touch else lane.get_by_role("form", name="Rename section", exact=True)
            expect(form).to_be_visible()
            expect(form.get_by_label("Section name", exact=True)).to_have_value(section_title)
            new_title = section_title + " renamed"
            form.get_by_label("Section name", exact=True).fill(new_title)
            received = []
            if touch:
                # The first update reaches Core, but the client loses its receipt.
                # A retry must reuse the exact mutation key and expected revision.
                def lose_rename_receipt(route):
                    args = route.request.post_data_json
                    if args.get("id") != section_record["id"]:
                        route.continue_()
                        return
                    received.append(args)
                    if len(received) == 1:
                        result = route.fetch().json()
                        assert result["status"] == "ok", result
                        route.fulfill(status=200, json={"unexpected": True})
                    else:
                        route.continue_()
                page.route("**/api/lifeos/v1/update", lose_rename_receipt)
            page.screenshot(path=str(output / ("ux24-rename-" + device + ".png")))
            activate(form.get_by_role("button", name="Save", exact=True))
            if touch:
                expect(form.get_by_role("button", name="Retry request", exact=True)).to_be_visible()
                expect(form.get_by_label("Section name", exact=True)).to_be_disabled()
                activate(form.get_by_role("button", name="Retry request", exact=True))
                expect(form).to_have_count(0)
                assert len(received) == 2 and received[0] == received[1], received
                page.unroute("**/api/lifeos/v1/update", lose_rename_receipt)
                page.evaluate("HTMLElement.prototype.showPopover = window.__originalPopover; delete window.__originalPopover")
            expect(form).to_have_count(0)
            expect(lane.get_by_text(new_title, exact=True)).to_be_visible()
            saved_section = core_call("get", {"id":section_record["id"]})["record"]
            assert saved_section["title"] == new_title and saved_section["revision"] == section_record["revision"] + 1
            assert core_call("get", {"id":task["id"]})["record"] == task
            page.reload()
            expect(lane.get_by_text(new_title, exact=True)).to_be_visible()
            expect(lane.get_by_text(task_title, exact=True)).to_be_visible()
            print("PASS UX24 SEC-001, SEC-002, MENU-001, MENU-003 " + device + (" SAVE-002" if touch else ""))

            # Cancel, Escape, and outside dismissal do not change a section.
            trigger = lane.get_by_role("button", name="Actions for section " + new_title, exact=True)
            activate(trigger)
            menu = page.get_by_role("group", name="Actions for section " + new_title, exact=True)
            activate(menu.get_by_role("button", name="Rename section", exact=True))
            form.get_by_label("Section name", exact=True).fill("Discard this change")
            activate(form.get_by_role("button", name="Cancel", exact=True))
            expect(form).to_have_count(0)
            expect(trigger).to_be_focused()
            activate(trigger)
            page.keyboard.press("Escape")
            expect(menu).to_have_count(0)
            expect(trigger).to_be_focused()
            print("PASS UX24 MENU-006, MENU-011 keyboard and section cancel focus " + device)
            activate(trigger)
            activate(lane.get_by_role("button", name=new_title, exact=True))
            expect(menu).to_have_count(0)
            assert core_call("get", {"id":section_record["id"]})["record"]["title"] == new_title

            # A large destination list must be scrollable and keyboard reachable.
            extra_sections = [
                core_call("create", {"kind":"Section","title":"UX24 menu destination " + device + " " + str(index),
                    "mutation_key":"ux24_menu_section_" + device + "_" + str(index),
                    "data":{"scope_type":"project","scope_id":project_record["id"],"position":index+2}})["record"]
                for index in range(18)
            ]
            project_option("Refresh workspace")
            expect(page.get_by_text(extra_sections[-1]["title"], exact=True)).to_be_visible()
            # The prior outside click collapsed this section. Reopen if necessary.
            section_head = lane.get_by_role("button", name=new_title, exact=True)
            if section_head.get_attribute("aria-expanded") != "true":
                activate(section_head)
            if touch:
                task_button=lane.get_by_role("button",name=task_title,exact=True)
                expect(lane.get_by_role("button",name="Actions for "+task_title,exact=True)).not_to_be_visible()
                activate(task_button)
                inspector=page.locator(".mobile-task-view")
                expect(inspector).to_be_visible()
                activate(inspector.get_by_role("button",name="Task actions",exact=True))
                task_menu=inspector.get_by_role("group",name="Task actions",exact=True)
                expect(task_menu.get_by_role("button",name="Move to "+extra_sections[-1]["title"],exact=True)).to_be_visible()
                expect(task_menu.get_by_role("button",name="Archive task",exact=True)).to_be_visible()
                assert task_menu.evaluate("el => el.scrollHeight > el.clientHeight")
                page.set_viewport_size({"width":844,"height":390})
                expect(inspector).to_be_visible()
                page.set_viewport_size({"width":390,"height":844})
                expect(task_menu).to_be_visible()
                page.keyboard.press("Escape")
                expect(task_menu).to_have_count(0)
                activate(inspector.get_by_role("button",name="Close task",exact=True))
                expect(inspector).to_have_count(0)
                print("PASS UX24 mobile inspector commands, scrolling and rotation")
            else:
                task_trigger = lane.get_by_role("button", name="Actions for " + task_title, exact=True)
                task_trigger.scroll_into_view_if_needed()
                activate(task_trigger)
                task_menu = page.get_by_role("group", name="Actions for " + task_title, exact=True)
                expect(task_menu).to_be_visible()
                expect(task_menu.get_by_role("button", name="Edit task", exact=True)).to_be_focused()
                assert task_menu.evaluate("el => el.scrollHeight > el.clientHeight")
                page.keyboard.press("ArrowDown")
                expect(task_menu.get_by_role("button", name="Edit inline", exact=True)).to_be_focused()
                page.keyboard.press("ArrowDown")
                expect(task_menu.get_by_role("button", name="Add subtask", exact=True)).to_be_focused()
                page.keyboard.press("End")
                expect(task_menu.get_by_role("button", name="Archive task", exact=True)).to_be_focused()
                assert task_menu.evaluate("el => el.scrollTop > 0")
                page.keyboard.press("ArrowDown")
                expect(task_menu.get_by_role("button", name="Edit task", exact=True)).to_be_focused()
                page.keyboard.press("ArrowUp")
                expect(task_menu.get_by_role("button", name="Archive task", exact=True)).to_be_focused()
                page.keyboard.press("Home")
                expect(task_menu.get_by_role("button", name="Edit task", exact=True)).to_be_focused()
                page.keyboard.press("Escape")
                expect(task_menu).to_have_count(0)
                activate(task_trigger)
                expect(task_menu).to_be_visible()
                section_head.evaluate("el => el.click()")
                expect(task_menu).to_have_count(0)
                expect(section_head).to_have_attribute("aria-expanded","false")
                activate(section_head)
                expect(task_trigger).to_be_visible()
                activate(task_trigger)
                expect(task_menu).to_be_visible()
                page.keyboard.press("Escape")
                expect(task_menu).to_have_count(0)
                print("PASS UX24 MENU-006/007/009 desktop keyboard and disclosure")

            # Exercise the actual portaled menu at controlled viewport corners.
            # Test-only fixed anchor coordinates isolate placement from page layout.
            original_style = trigger.get_attribute("style")
            for corner in ("top-left","top-right","bottom-left","bottom-right"):
                trigger.evaluate("""(el, corner) => {
                    Object.assign(el.style, {position:'fixed', zIndex:'9999', top:'auto',
                        right:'auto', bottom:'auto', left:'auto',
                        [corner.startsWith('top')?'top':'bottom']:'8px',
                        [corner.endsWith('left')?'left':'right']:'8px'});
                }""",corner)
                box = trigger.bounding_box()
                assert box, corner
                assert box["x"] < 20 if corner.endswith("left") else box["x"]+box["width"] > page.viewport_size["width"]-20
                assert box["y"] < 20 if corner.startswith("top") else box["y"]+box["height"] > page.viewport_size["height"]-20
                trigger.evaluate("el => el.click()")
                expect(menu).to_be_visible()
                assert menu.evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    return r.left>=0 && r.top>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1;
                }"""), corner
                page.keyboard.press("Escape")
                expect(menu).to_have_count(0)
            trigger.evaluate("(el, style) => style===null ? el.removeAttribute('style') : el.setAttribute('style',style)",original_style)
            print("PASS UX24 MENU-002 controlled anchors at four viewport corners " + device)

            for record in extra_sections:
                assert core_call("archive", {"id":record["id"],"expected_revision":record["revision"],
                    "mutation_key":"ux24_cleanup_" + record["id"]})["status"] == "ok"

            # Verify the filter is exposed and functional, not just implemented internally.
            visit("calendar", ".calendar-view")
            activate(page.get_by_role("button",name="Search workspace",exact=True))
            local_dialog=page.get_by_role("dialog",name="Command palette",exact=True)
            activate(local_dialog.get_by_role("button",name="This view",exact=False))
            local_dialog.get_by_role("textbox",name="Filter this view",exact=True).fill("UX24 no matches")
            activate(local_dialog.get_by_role("button",name="Apply filter",exact=True))
            expect(local_dialog).to_have_count(0)
            expect(page.locator(".calendar-view").get_by_text("Synthetic calendar event", exact=True)).to_have_count(0)
            print("PASS UX24 MENU-004, MENU-005, SEC-003, NAV-010 " + device)
            activate(primary.get_by_role("button", name="Today", exact=True))
            expect(page.locator(".today-page")).to_be_visible()
            expect(page.get_by_role("button",name="Clear view filter",exact=True)).to_have_count(0)
            activate(page.get_by_role("button",name="Search workspace",exact=True))
            activate(local_dialog.get_by_role("button",name="This view",exact=False))
            expect(local_dialog.get_by_role("textbox",name="Filter this view",exact=True)).to_have_value("")
            page.keyboard.press("Escape")
            expect(local_dialog).to_have_count(0)
            print("PASS UX24 NAV-011 filter does not leak between views " + device)
            # Exercise linked creation using actual UI mutations and Core reads.
            visit("inbox", ".inbox-unified")
            linked_records = []

            def create_from_menu(option, dialog_name, title, kind, expected_area=None):
                open_add()
                for retired in ("Collection", "Page"):
                    expect(create_menu.get_by_text(retired, exact=True)).to_have_count(0)
                activate(create_menu.get_by_text(option, exact=True))
                form = page.get_by_role("dialog", name=dialog_name, exact=True)
                form.get_by_label("Title", exact=True).fill(title)
                if expected_area:
                    expect(form.get_by_label("Area", exact=True)).to_have_value(expected_area)
                if kind=="Goal":
                    expect(form.get_by_label("Area", exact=True).locator("option[value='']")).to_have_js_property("disabled", True)
                activate(form.get_by_role("button", name="Create", exact=True))
                expect(form).to_have_count(0)
                record = next(row for row in core_call("list", {"kind":kind,"full":True,"limit":50})["items"] if row["title"] == title)
                linked_records.append(record)
                return record

            prefix = "UX24 scope " + device
            linked_area = create_from_menu("Area", "Create areas", prefix + " area", "Area")

            def open_linked_area(with_children):
                if touch:
                    activate(primary.get_by_role("button", name="Browse", exact=True))
                    surface = page.locator(".browse-page")
                    if with_children:
                        toggle=surface.get_by_role("button",name=__import__("re").compile(r"^(Expand|Collapse) "+__import__("re").escape(linked_area["title"])+r"$"))
                        expect(toggle).to_be_visible()
                        if toggle.get_attribute("aria-expanded")!="true":
                            activate(toggle)
                        expect(toggle).to_have_attribute("aria-expanded","true")
                    else:
                        expect(surface.get_by_role("button",name="Expand "+linked_area["title"],exact=True)).to_have_count(0)
                    activate(surface.get_by_role("button", name=linked_area["title"], exact=True))
                else:
                    areas = primary.get_by_role("button", name="Areas", exact=True)
                    if areas.get_attribute("aria-expanded") != "true":
                        activate(areas)
                    if not with_children:
                        expect(primary.get_by_role("button", name="Expand " + linked_area["title"], exact=True)).to_have_count(0)
                    activate(primary.get_by_role("button", name=linked_area["title"], exact=True))
                expect(page.locator(".area-detail")).to_be_visible()
                expect(page.locator(".header h1")).to_have_text(linked_area["title"])

            open_linked_area(False)
            expect(page.locator(".area-detail .area-goals, .area-detail .space-links")).to_have_count(0)
            linked_goal = create_from_menu("Goal", "Create goals", prefix + " goal", "Goal", linked_area["id"])
            assert linked_goal["area_id"] == linked_area["id"]
            goal_group = page.locator(".area-goal").filter(has_text=linked_goal["title"])
            expect(goal_group).to_be_visible()
            expect(page.locator(".area-detail .space-links")).to_have_count(0)
            activate(goal_group.get_by_role("button", name="Open goal", exact=False))
            expect(page.locator(".goal-page")).to_be_visible()
            linked_project = create_from_menu("Project", "Create projects", prefix + " project", "Project", linked_area["id"])
            assert linked_project["area_id"] == linked_area["id"]
            assert linked_project["data"]["goal_id"] == linked_goal["id"]
            activate(page.locator(".goal-page").get_by_role("button", name=linked_project["title"], exact=True))
            expect(page.locator(".project-view")).to_be_visible()

            open_add()
            activate(create_menu.get_by_text("Task", exact=True))
            form = page.get_by_role("dialog", name="Create task", exact=True)
            linked_task_title = prefix + " task"
            form.get_by_role("textbox", name="Task name", exact=True).fill(linked_task_title)
            activate(form.get_by_role("button", name="Add task", exact=True))
            expect(form).to_have_count(0)
            linked_task = next(row for row in core_call("list", {"kind":"Task","project_id":linked_project["id"],"full":True,"limit":50})["items"] if row["title"] == linked_task_title)
            linked_records.append(linked_task)
            assert linked_task["area_id"] == linked_area["id"]
            assert linked_task["project_id"] == linked_project["id"]
            page.reload()
            expect(page.locator(".project-view").get_by_text(linked_task_title, exact=True)).to_be_visible()
            open_linked_area(True)
            expect(page.locator(".area-goal").filter(has_text=linked_goal["title"]).get_by_role("button", name=linked_project["title"], exact=True)).to_be_visible()
            print("PASS UX24 CREATE-013/014/015/016, NAV-005/006 linked creation " + device)

            # Stage II: round-trip the ordinary task inspector, not a Core-only edit.
            edit_fixture = core_call("create", {"kind":"Task","title":prefix+" literal завтра #метка каждый день",
                "project_id":linked_project["id"],"area_id":linked_area["id"],
                "mutation_key":"ux24_task_edit_"+device,
                "data":{"status":"todo","due_date":"2027-01-10","labels":"original","repeat":"weekly"}})["record"]
            linked_records.append(edit_fixture)
            visit("project:" + linked_project["id"], ".project-view")
            edit_title = edit_fixture["title"]
            new_edit_title = prefix + " renamed завтра #буквально"
            activate(page.locator(".project-view").get_by_role("button", name=edit_title, exact=True))
            edit_form = page.locator(".mobile-task-view")

            def property_editor(field, trigger):
                expect(edit_form).to_be_visible()
                activate(edit_form.get_by_role("button", name=trigger, exact=True))
                surface = "mobile" if touch else "desktop"
                form = page.locator(f'.{surface}-task-field[data-{surface}-field="{field}"]')
                expect(form).to_be_visible()
                return form

            def option(label):
                field, trigger = {
                    "Description": ("description", "Edit description"),
                    "Status": ("status", "Status"),
                    "Priority": ("priority", "Priority"),
                    "Labels": ("labels", "Labels"),
                    "Repeat": ("repeat", "Repeat"),
                    "Scheduled": ("schedule", "Scheduled"),
                    "Deadline": ("date", "Deadline"),
                    "Project": ("project", "Move to"),
                    "Section": ("section", "Section"),
                    "Parent task": ("parent", "Parent task"),
                }[label]
                return property_editor(field, trigger)

            def name_editor():
                return property_editor("title", "Edit task name")

            def save_property(form, title=False):
                activate(form.get_by_role("button", name="Save" if title else "Done", exact=True))
                expect(form).to_have_count(0)
                expect(edit_form).to_be_visible()

            def close_detail():
                activate(edit_form.get_by_role("button", name="Close task", exact=True))
                expect(edit_form).to_have_count(0)

            def change_name(name):
                form = name_editor()
                form.get_by_role("textbox", name="Task name", exact=True).fill(name)
                save_property(form, title=True)

            change_name(new_edit_title)
            description_panel = option("Description")
            description_panel.get_by_placeholder("Add details").fill("First paragraph\n\n<literal>Second paragraph</literal>")
            save_property(description_panel)
            status_panel = option("Status")
            status_panel.get_by_role("combobox", name="Status", exact=True).fill("reviewing")
            save_property(status_panel)
            priority_panel = option("Priority")
            activate(priority_panel.get_by_role("button", name="High", exact=True))
            save_property(priority_panel)
            labels_panel = option("Labels")
            labels_panel.get_by_placeholder("work, personal").fill("alpha, beta, alpha")
            labels_panel.get_by_placeholder("Add label").fill("beta")
            activate(labels_panel.get_by_role("button", name="Add", exact=True))
            save_property(labels_panel)
            before_repeat = core_call("get", {"id": edit_fixture["id"]})["record"]
            repeat_panel = option("Repeat")
            repeat_panel.get_by_placeholder("Daily, weekly, каждый день").fill("every 0 days")
            expect(repeat_panel.get_by_text("Unsupported recurrence.", exact=False)).to_be_visible()
            expect(repeat_panel.get_by_role("button", name="Done", exact=True)).to_be_disabled()
            assert core_call("get", {"id": edit_fixture["id"]})["record"] == before_repeat
            repeat_panel.get_by_placeholder("Daily, weekly, каждый день").fill("daily")
            save_property(repeat_panel)
            close_detail()
            edited = core_call("get", {"id": edit_fixture["id"]})["record"]
            assert edited["id"] == edit_fixture["id"] and edited["revision"] == edit_fixture["revision"] + 6
            assert edited["title"] == new_edit_title
            assert edited["data"]["description"] == "First paragraph\n\n<literal>Second paragraph</literal>"
            assert edited["data"]["status"] == "reviewing" and edited["data"]["priority"] == "high"
            assert edited["data"]["labels"] == "alpha, beta" and edited["data"]["repeat"] == "daily"
            assert edited["data"]["due_date"] == "2027-01-10"
            page.reload()
            activate(page.locator(".project-view").get_by_role("button", name=new_edit_title, exact=True))
            expect(edit_form.get_by_role("button", name="Edit task name", exact=True)).to_have_text(new_edit_title)
            description_panel = option("Description")
            description_panel.get_by_placeholder("Add details").fill("Final description")
            save_property(description_panel)
            priority_panel = option("Priority")
            activate(priority_panel.get_by_role("button", name="Normal", exact=True))
            save_property(priority_panel)
            labels_panel = option("Labels")
            labels_panel.get_by_placeholder("work, personal").fill("beta")
            save_property(labels_panel)
            close_detail()
            edited = core_call("get", {"id": edit_fixture["id"]})["record"]
            assert edited["title"] == new_edit_title and edited["data"]["priority"] == "normal" and edited["data"]["labels"] == "beta"
            assert edited["data"]["due_date"] == "2027-01-10" and edited["data"]["repeat"] == "daily"
            print("PASS UX24 TASK-002/003/004/005/006/010 literal edit, fields and recurrence validation "+device)

            # Dates are independent, including midnight as an explicit time.
            activate(page.locator(".project-view").get_by_role("button", name=new_edit_title, exact=True))
            schedule_panel = option("Scheduled")
            natural=schedule_panel.get_by_role("textbox",name="Schedule from text",exact=True)
            natural.fill("2027-01-08")
            natural.press("Enter")
            expect(schedule_panel.locator('[data-calendar-day="2027-01-08"]')).to_have_attribute("aria-pressed","true")
            activate(schedule_panel.get_by_role("button",name="Time",exact=True))
            schedule_panel.get_by_label("Scheduled time",exact=True).fill("00:00")
            activate(schedule_panel.get_by_role("button",name="Done with time",exact=True))
            save_property(schedule_panel)
            edited = core_call("get", {"id": edit_fixture["id"]})["record"]
            assert edited["data"]["due_date"] == "2027-01-10"
            assert edited["data"]["scheduled_has_time"] is True
            planned_at = edited["data"]["scheduled_at"]
            assert page.evaluate("(date) => {const d=new Date(date);return d.getDate()===8 && d.getHours()===0 && d.getMinutes()===0;}", planned_at)
            deadline_panel = option("Deadline")
            activate(deadline_panel.get_by_role("button", name="No date", exact=True))
            save_property(deadline_panel)
            edited = core_call("get", {"id": edit_fixture["id"]})["record"]
            assert not edited["data"].get("due_date") and edited["data"]["scheduled_at"] == planned_at
            close_detail()
            page.reload()
            activate(page.locator(".project-view").get_by_role("button", name=new_edit_title, exact=True))
            schedule_panel = option("Scheduled")
            expect(schedule_panel.locator('[data-calendar-day="2027-01-08"]')).to_have_attribute("aria-pressed","true")
            activate(schedule_panel.get_by_role("button",name="Time",exact=True))
            expect(schedule_panel.get_by_label("Scheduled time",exact=True)).to_have_value("00:00")
            activate(schedule_panel.get_by_role("button",name="Done with time",exact=True))
            activate(schedule_panel.get_by_role("button",name="No date",exact=True))
            save_property(schedule_panel)
            deadline_panel = option("Deadline")
            natural=deadline_panel.get_by_role("textbox",name="Deadline from text",exact=True)
            natural.fill("2027-01-10")
            natural.press("Enter")
            expect(deadline_panel.locator('[data-calendar-day="2027-01-10"]')).to_have_attribute("aria-pressed","true")
            save_property(deadline_panel)
            close_detail()
            edited = core_call("get", {"id": edit_fixture["id"]})["record"]
            assert edited["data"]["due_date"] == "2027-01-10" and not edited["data"].get("scheduled_at")
            assert edited["data"]["scheduled_has_time"] is False
            print("PASS UX24 TASK-007/008 independent deadline and explicit midnight scheduling "+device)

            if touch:
                # The combined picker must commit date, time and repeat as one
                # revision without touching the independent deadline or title.
                before=edited
                activate(page.locator(".project-view").get_by_role("button",name=new_edit_title,exact=True))
                schedule_panel=option("Scheduled")
                natural=schedule_panel.get_by_role("textbox",name="Schedule from text",exact=True)
                natural.fill("2027-01-15 16:30")
                natural.press("Enter")
                activate(schedule_panel.get_by_role("button",name="Repeat",exact=True))
                schedule_panel.get_by_label("Repeat rule",exact=True).fill("every 0 days")
                expect(schedule_panel.get_by_role("alert")).to_contain_text("Unsupported recurrence.")
                schedule_panel.get_by_label("Repeat rule",exact=True).fill("every 3 days")
                activate(schedule_panel.get_by_role("button",name="Done with repeat",exact=True))
                assert core_call("get",{"id":edit_fixture["id"]})["record"]==before
                save_property(schedule_panel)
                after=core_call("get",{"id":edit_fixture["id"]})["record"]
                assert after["revision"]==before["revision"]+1
                assert after["title"]==before["title"]
                assert after["data"]["due_date"]==before["data"]["due_date"]
                assert after["data"]["recurrence"]["unit"]=="day"
                assert after["data"]["recurrence"]["interval"]==3
                assert after["data"]["scheduled_has_time"] is True
                assert page.evaluate("(date)=>{const d=new Date(date);return d.getDate()===15 && d.getHours()===16 && d.getMinutes()===30;}",after["data"]["scheduled_at"])
                close_detail()
                print("PASS UX24 mobile temporal picker atomic schedule and recurrence "+device)

            visit("area:" + linked_area["id"], ".area-detail")


            # An embedded dashboard block has its own source scope, not the
            # surrounding area's scope. Test explicit foreign and unscoped sources.
            scoped_page = core_call("create", {"kind":"WorkspacePage",
                "title":prefix + " scoped dashboard","mutation_key":"ux24_scope_page_" + device,
                "data":{"layout":[
                    {"key":"unscoped","type":"table","title":"Unscoped tasks","source":{"kind":"Task"},"columns":[{"field":"title","label":"Task"}]},
                    {"key":"foreign","type":"table","title":"Foreign tasks","source":{"kind":"Task","area_id":area_id},"columns":[{"field":"title","label":"Task"}]}
                ]}})["record"]
            linked_records.append(scoped_page)
            current_area = core_call("get", {"id":linked_area["id"]})["record"]
            linked_area = core_call("update", {"id":current_area["id"],"expected_revision":current_area["revision"],
                "mutation_key":"ux24_scope_area_page_" + device,"data":{"workspace_page_id":scoped_page["id"]}})["record"]
            assert core_call("get", {"id":linked_area["id"]})["record"]["data"]["workspace_page_id"] == scoped_page["id"]
            page.reload()
            expect(page.locator(".area-detail")).to_be_visible()
            scoped_dashboard = page.locator(".area-detail .dashboard-page")
            expect(scoped_dashboard).to_be_visible()
            for block_title, expected_area in (("Unscoped tasks", None), ("Foreign tasks", area_id)):
                activate(scoped_dashboard.get_by_role("button", name="Add record to " + block_title, exact=True))
                form = page.get_by_role("dialog", name="Create task", exact=True)
                name = prefix + " " + block_title
                form.get_by_role("textbox", name="Task name", exact=True).fill(name)
                with page.expect_response(lambda response: response.url.endswith("/api/lifeos/v1/create") and response.request.post_data_json.get("title") == name) as created_response:
                    activate(form.get_by_role("button", name="Add task", exact=True))
                expect(form).to_have_count(0)
                receipt = created_response.value.json()
                assert receipt["status"] == "ok", receipt
                persisted = core_call("get", {"id":receipt["record"]["id"]})["record"]
                linked_records.append(persisted)
                assert persisted.get("area_id") == expected_area and not persisted.get("project_id"), persisted
            page.reload()
            expect(scoped_dashboard.get_by_role("button", name="Add record to Foreign tasks", exact=True)).to_be_visible()
            assert all(core_call("get", {"id":item["id"]})["record"].get("area_id") == item.get("area_id") for item in linked_records[-2:])
            print("PASS UX24 CREATE-018 embedded dashboard preserves unscoped and foreign area " + device)


            # Existing synthetic study subject is intentionally accessed through its direct route.
            subject = core_call("list", {"kind":"CollectionRecord","collection_id":subject_table["id"],"full":True,"limit":50})["items"][0]
            visit("subject:" + subject["id"], ".subject-view")
            activate(page.get_by_role("button",name="Quick add task",exact=True) if touch else page.locator(".subject-view .space-header-actions").get_by_role("button", name="+ New task", exact=True))
            expect(create_menu).to_have_count(0)
            form = page.get_by_role("dialog", name="Create task", exact=True)
            subject_task_title = prefix + " subject task"
            form.get_by_role("textbox", name="Task name", exact=True).fill(subject_task_title)
            activate(form.get_by_role("button", name="Add task", exact=True))
            expect(form).to_have_count(0)
            subject_task = next(row for row in core_call("list", {"kind":"Task","subject_id":subject["id"],"full":True,"limit":50})["items"] if row["title"] == subject_task_title)
            linked_records.append(subject_task)
            assert subject_task["area_id"] == subject_table["area_id"] and subject_task["data"]["subject_id"] == subject["id"]
            open_add()
            activate(create_menu.get_by_text("Note", exact=True))
            form = page.get_by_role("dialog", name="Create note", exact=True)
            note_title = prefix + " note"
            form.get_by_label("Title", exact=True).fill(note_title)
            expect(form.get_by_label("Body", exact=True)).to_have_count(0)
            activate(form.get_by_role("button", name="Create", exact=True))
            expect(form).to_have_count(0)
            document = page.locator("[data-notes-workspace]")
            expect(document.get_by_role("heading", name=note_title, exact=True)).to_be_visible()
            expect_document_mode(page,"live")
            note = next(row for row in core_call("list", {"kind":"JournalEntry","subject_id":subject["id"],"full":True,"limit":50})["items"] if row["title"] == note_title)
            linked_records.append(note)
            assert page.url.endswith("#note:" + note["id"])
            assert note["area_id"] == subject_table["area_id"] and note["data"]["subject_id"] == subject["id"]
            assert note["data"]["body"] == ""
            choose_document_mode(page,"source")
            content = document.locator(".cm-content")
            activate(content)
            page.keyboard.insert_text("Synthetic subject note body")
            expect(content).to_have_text("Synthetic subject note body")
            expect(document.get_by_role("status", name="Document save status", exact=True)).to_have_attribute("data-save-phase", "clean")
            assert core_call("get", {"id":note["id"]})["record"]["data"]["body"] == "Synthetic subject note body"
            visit("subject:" + subject["id"], ".subject-view")
            page.reload()
            expect(page.locator(".subject-view").get_by_text(subject_task_title, exact=True)).to_be_visible()
            expect(page.locator(".subject-view").get_by_text(note_title, exact=True)).to_have_count(0)
            # Touch capability alone does not identify a mobile OS. The app
            # uses a native select only for mobile user agents.
            native_options = page.get_by_role("combobox",name="Subject options",exact=True)
            if native_options.count():
                native_options.select_option(label="Notes")
            else:
                activate(page.get_by_role("button",name="Subject options",exact=True))
                activate(page.get_by_role("group",name="Subject options",exact=True).get_by_role("button",name="Notes",exact=True))
            expect(page.locator("[data-notes-workspace]").get_by_role("button",name=note_title,exact=True)).to_be_visible()
            page.reload()
            expect(page.locator("[data-notes-workspace]").get_by_role("button",name=note_title,exact=True)).to_be_visible()
            visit("subject:" + subject["id"], ".subject-view")
            expect(page.locator(".subject-view").get_by_text(subject_task_title, exact=True)).to_be_visible()
            print("PASS UX24 CREATE-017 subject task and note persistence " + device)

            # Move one real task through independent project/area/subject relations.
            # The fixture sections isolate scope validation from section creation UI.
            second_subject = core_call("create", {"kind":"CollectionRecord",
                "title":prefix+" destination subject","collection_id":subject_table["id"],
                "mutation_key":"ux24_move_subject_"+device,"data":subject["data"]})["record"]
            area_section = core_call("create", {"kind":"Section","title":prefix+" area lane",
                "mutation_key":"ux24_move_area_section_"+device,
                "data":{"scope_type":"area","scope_id":linked_area["id"],"position":0}})["record"]
            subject_section = core_call("create", {"kind":"Section","title":prefix+" subject lane",
                "mutation_key":"ux24_move_subject_section_"+device,
                "data":{"scope_type":"subject","scope_id":subject["id"],"position":0}})["record"]
            linked_records.extend([second_subject, area_section, subject_section])
            page.reload()
            def open_moving_task():
                activate(page.get_by_role("button",name=subject_task_title,exact=True))
                expect(edit_form).to_be_visible()
            def choice(panel, label, value):
                return panel.get_by_role("listbox", name=label, exact=True).locator(
                    '[role="option"][data-value="' + value + '"]'
                )

            def scope_field(panel, label, value):
                if label in ("Project", "Area", "Subject"):
                    links = panel.get_by_role("checkbox", name="Keep other links")
                    if links.count():
                        links.check()
                target = choice(panel, label, value)
                expect(target).to_have_count(1)
                activate(target)
                expect(target).to_have_attribute("aria-selected", "true")

            def save_move(panel):
                save_property(panel)
                close_detail()
                return core_call("get", {"id": subject_task["id"]})["record"]

            open_moving_task()
            panel = option("Project")
            scope_field(panel, "Project", project_record["id"])
            scope_field(panel, "Section", saved_section["id"])
            moved = save_move(panel)
            assert moved["project_id"]==project_record["id"] and moved["area_id"]==subject_table["area_id"]
            assert moved["data"]["subject_id"]==subject["id"] and moved["data"]["section_id"]==saved_section["id"]
            visit("project:"+project_record["id"], ".project-view")
            open_moving_task()
            panel = option("Project")
            scope_field(panel, "Project", linked_project["id"])
            scope_field(panel, "Area", linked_area["id"])
            expect(choice(panel, "Section", "")).to_have_attribute("aria-selected", "true")
            expect(choice(panel, "Section", saved_section["id"])).to_have_count(0)
            scope_field(panel, "Section", area_section["id"])
            moved = save_move(panel)
            assert moved["project_id"]==linked_project["id"] and moved["area_id"]==linked_area["id"]
            assert moved["data"]["subject_id"]==subject["id"] and moved["data"]["section_id"]==area_section["id"]
            visit("project:"+linked_project["id"], ".project-view")
            open_moving_task()
            panel = option("Project")
            scope_field(panel, "Project", "")
            expect(choice(panel, "Section", area_section["id"])).to_have_attribute("aria-selected", "true")
            moved = save_move(panel)
            assert not moved.get("project_id") and moved["area_id"]==linked_area["id"]
            assert moved["data"]["subject_id"]==subject["id"] and moved["data"]["section_id"]==area_section["id"]
            # Inbox is unscoped; a subject task remains reachable from its subject.
            visit("inbox", ".inbox-unified")
            expect(page.locator(".inbox-unified").get_by_role("button", name=subject_task_title, exact=True)).to_have_count(0)
            visit("subject:"+subject["id"], ".subject-view")
            open_moving_task()
            panel = option("Project")
            scope_field(panel, "Area", subject_table["area_id"])
            expect(choice(panel, "Section", "")).to_have_attribute("aria-selected", "true")
            scope_field(panel, "Section", subject_section["id"])
            moved = save_move(panel)
            assert moved["area_id"]==subject_table["area_id"] and moved["data"]["section_id"]==subject_section["id"]
            open_moving_task()
            panel = option("Project")
            expect(panel.get_by_role("listbox",name="Subject collection",exact=True)).to_have_count(0)
            scope_field(panel, "Subject", second_subject["id"])
            expect(choice(panel, "Section", "")).to_have_attribute("aria-selected", "true")
            moved = save_move(panel)
            assert moved["data"]["subject_id"]==second_subject["id"] and not moved["data"].get("section_id")
            assert moved["area_id"]==subject_table["area_id"] and not moved.get("project_id")
            visit("subject:"+second_subject["id"],".subject-view")
            expect(page.get_by_role("button",name=subject_task_title,exact=True)).to_be_visible()
            page.reload()
            expect(page.get_by_role("button",name=subject_task_title,exact=True)).to_be_visible()
            assert core_call("get",{"id":subject_task["id"]})["record"]==moved
            print("PASS UX24 TASK-011/012/013/014/015 task scope and compatible section persistence "+device)

            # Reparent an existing child, then promote it without rewriting its descendants.
            def make_tree_task(suffix, data):
                row=core_call("create",{"kind":"Task","title":prefix+" tree "+suffix,
                    "area_id":linked_area["id"],"project_id":linked_project["id"],
                    "mutation_key":"ux24_parent_"+suffix+"_"+device,"data":data})["record"]
                linked_records.append(row)
                return row
            other_parent=make_tree_task("other",{})
            child=make_tree_task("child",{"parent_id":linked_task["id"],"position":1024})
            grandchild=make_tree_task("grandchild",{"parent_id":child["id"]})
            visit("project:"+linked_project["id"],".project-view")
            activate(page.locator(".project-view").get_by_role("button",name=child["title"],exact=True))
            with page.expect_response(lambda response:
                    response.url.endswith("/api/lifeos/v1/list") and
                    response.request.post_data_json.get("exact_task_scope") is True) as parents:
                parent_panel=option("Parent task")
            scope_request=parents.value.request.post_data_json
            assert scope_request["project_id"]==child["project_id"]
            assert scope_request["area_id"]==child["area_id"] and "subject_id" not in scope_request
            expect(choice(parent_panel, "Parent", other_parent["id"])).to_have_count(1)
            expect(choice(parent_panel, "Parent", linked_task["id"])).to_have_attribute("aria-selected", "true")
            for prohibited in (child, grandchild):
                expect(choice(parent_panel, "Parent", prohibited["id"])).to_have_count(0)
            expect(parent_panel.get_by_role("textbox")).to_have_count(1)
            search_parent=parent_panel.get_by_label("Search parent tasks", exact=True)
            parent_results=parent_panel.get_by_role("listbox", name="Parent", exact=True)
            unfiltered_height=parent_results.bounding_box()["height"]
            search_parent.fill("No such parent "+device)
            expect(parent_results.get_by_role("option")).to_have_count(0)
            expect(parent_results.get_by_text("No matches", exact=True)).to_be_visible()
            assert abs(parent_results.bounding_box()["height"]-unfiltered_height)<1
            search_parent.fill(other_parent["title"].upper())
            expect(choice(parent_panel, "Parent", linked_task["id"])).to_have_count(0)
            expect(choice(parent_panel, "Parent", other_parent["id"])).to_have_count(1)
            search_parent.press("Escape")
            expect(search_parent).to_have_value("")
            expect(choice(parent_panel, "Parent", linked_task["id"])).to_have_attribute("aria-selected", "true")
            search_parent.fill(other_parent["title"])
            scope_field(parent_panel, "Parent", other_parent["id"])
            save_property(parent_panel)
            close_detail()
            moved_child=core_call("get",{"id":child["id"]})["record"]
            assert moved_child["data"]["parent_id"]==other_parent["id"] and moved_child["data"].get("position") is None
            assert moved_child["area_id"]==linked_area["id"] and moved_child["project_id"]==linked_project["id"]
            assert core_call("get",{"id":grandchild["id"]})["record"]==grandchild
            page.reload()
            activate(page.locator(".project-view").get_by_role("button",name=child["title"],exact=True))
            parent_panel=option("Parent task")
            expect(choice(parent_panel, "Parent", other_parent["id"])).to_have_attribute("aria-selected", "true")
            scope_field(parent_panel, "Parent", "")
            save_property(parent_panel)
            close_detail()
            promoted=core_call("get",{"id":child["id"]})["record"]
            assert promoted["data"]["parent_id"] is None and promoted["data"]["position"] is None
            assert promoted["project_id"]==child["project_id"] and promoted["area_id"]==child["area_id"]
            assert core_call("get",{"id":grandchild["id"]})["record"]==grandchild
            page.reload()
            expect(page.locator(".project-view").get_by_role("button",name=child["title"],exact=True)).to_be_visible()
            print("PASS UX24 SUB-009/010 reparent and promote, preserve descendants "+device)

            # Explicit whole-tree movement; ordinary edits never silently cascade.
            move_root=make_tree_task("move_root",{})
            move_child=make_tree_task("move_child",{"parent_id":move_root["id"],"description":"Keep child text","due_date":"2027-01-11"})
            move_nested=make_tree_task("move_nested",{"parent_id":move_child["id"],"status":"doing"})
            page.reload()
            activate(page.locator(".project-view").get_by_role("button",name=move_root["title"],exact=True))
            scope_panel = option("Project")
            scope_field(scope_panel, "Project", project_record["id"])
            scope_field(scope_panel, "Section", saved_section["id"])
            whole_tree = scope_panel.get_by_role("checkbox", name="Move task and its subtasks", exact=True)
            expect(whole_tree).not_to_be_checked()
            activate(whole_tree)
            expect(whole_tree).to_be_checked()
            save_property(scope_panel)
            close_detail()
            for original in (move_root,move_child,move_nested):
                current=core_call("get",{"id":original["id"]})["record"]
                assert current["project_id"]==project_record["id"] and current["area_id"]==original["area_id"]
                assert current["data"]["section_id"]==saved_section["id"]
                assert current["data"].get("parent_id")==original["data"].get("parent_id")
                assert current["data"].get("status")==original["data"].get("status")
                assert current["data"].get("description")==original["data"].get("description")
                assert current["data"].get("due_date")==original["data"].get("due_date")
            visit("project:"+project_record["id"],".project-view")
            tree_lane=page.locator('.task-section[data-section-key="'+saved_section["id"]+'"]')
            for original in (move_root,move_child,move_nested):
                expect(tree_lane.get_by_role("button",name=original["title"],exact=True)).to_be_visible()
            page.reload()
            expect(tree_lane.get_by_role("button",name=move_nested["title"],exact=True)).to_be_visible()
            # Same tree through the normal editor with opt-in left off.
            activate(tree_lane.get_by_role("button",name=move_root["title"],exact=True))
            scope_panel = option("Project")
            scope_field(scope_panel, "Project", linked_project["id"])
            expect(scope_panel.get_by_role("checkbox", name="Move task and its subtasks", exact=True)).not_to_be_checked()
            save_property(scope_panel)
            close_detail()
            assert core_call("get",{"id":move_root["id"]})["record"]["project_id"]==linked_project["id"]
            assert core_call("get",{"id":move_child["id"]})["record"]["project_id"]==project_record["id"]
            assert core_call("get",{"id":move_nested["id"]})["record"]["project_id"]==project_record["id"]
            visit("project:"+linked_project["id"],".project-view")
            expect(page.locator(".project-view").get_by_role("button",name=move_root["title"],exact=True)).to_be_visible()
            print("PASS UX24 SUB-011 opt-in subtree move, preserve independent mode "+device)

            # Create nested children through the same desktop/touch row action.
            lifecycle_root=make_tree_task("lifecycle_root",{"status":"doing"})
            page.reload()
            project_view=page.locator(".project-view")
            def create_lifecycle_child(parent, suffix):
                if touch:
                    activate(project_view.get_by_role("button",name=parent["title"],exact=True))
                    activate(edit_form.get_by_role("button",name="Add subtask",exact=True))
                else:
                    label="Actions for "+parent["title"]
                    activate(project_view.get_by_role("button",name=label,exact=True))
                    activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name="Add subtask",exact=True))
                child_form=page.get_by_role("dialog",name="Create task",exact=True)
                name=prefix+" "+suffix
                child_form.get_by_role("textbox",name="Task name",exact=True).fill(name)
                activate(child_form.get_by_role("button",name="Add task",exact=True))
                expect(child_form).to_have_count(0)
                if touch:
                    close_detail()
                records=core_call("list",{"kind":"Task","project_id":linked_project["id"],"query":name,"full":True,"limit":50})["items"]
                record=next(row for row in records if row["title"]==name)
                assert record["data"]["parent_id"]==parent["id"]
                assert record["project_id"]==parent["project_id"] and record["area_id"]==parent["area_id"]
                linked_records.append(record)
                expect(project_view.get_by_role("button",name=name,exact=True)).to_be_visible()
                return record

            lifecycle_child=create_lifecycle_child(lifecycle_root,"lifecycle child")
            lifecycle_nested=create_lifecycle_child(lifecycle_child,"lifecycle nested")
            root_toggle=project_view.get_by_role("button",name="Collapse subtasks of "+lifecycle_root["title"],exact=True)
            activate(root_toggle)
            expect(project_view.get_by_role("button",name=lifecycle_child["title"],exact=True)).not_to_be_visible()
            expect(project_view.get_by_role("button",name=lifecycle_nested["title"],exact=True)).not_to_be_visible()
            expand=project_view.get_by_role("button",name="Expand subtasks of "+lifecycle_root["title"],exact=True)
            if touch:
                activate(expand)
            else:
                expand.focus()
                page.keyboard.press("Enter")
            expect(project_view.get_by_role("button",name=lifecycle_nested["title"],exact=True)).to_be_visible()
            activate(project_view.get_by_role("button",name=lifecycle_child["title"],exact=True))
            description = option("Description")
            description.get_by_placeholder("Add details").fill("Independent child edit")
            save_property(description)
            close_detail()
            lifecycle_child=core_call("get",{"id":lifecycle_child["id"]})["record"]
            assert lifecycle_child["data"]["description"]=="Independent child edit"
            assert core_call("get",{"id":lifecycle_root["id"]})["record"]==lifecycle_root
            assert core_call("get",{"id":lifecycle_nested["id"]})["record"]==lifecycle_nested
            print("PASS UX24 SUB-001/002/003/004 child creation, collapse and independent edit "+device)

            # A terminal sibling must not be changed by completion or Undo.
            terminal=make_tree_task("lifecycle_terminal",{"parent_id":lifecycle_root["id"],"status":"done"})
            page.reload()
            activate(project_view.get_by_role("button",name="Complete "+lifecycle_root["title"],exact=True))
            expect(page.get_by_text("Task completed",exact=True)).to_be_visible()
            for original in (lifecycle_root,lifecycle_child,lifecycle_nested):
                current=core_call("get",{"id":original["id"]})["record"]
                assert current["data"]["status"]=="done" and current["revision"]==original["revision"]+1
                expect(project_view.get_by_role("button",name=original["title"],exact=True)).to_have_count(0)
            assert core_call("get",{"id":terminal["id"]})["record"]==terminal
            activate(page.get_by_role("button",name="Undo",exact=True))
            expect(page.get_by_text("Completion undone",exact=True)).to_be_visible()
            for original in (lifecycle_root,lifecycle_child,lifecycle_nested):
                current=core_call("get",{"id":original["id"]})["record"]
                assert current["data"]==original["data"] and current["revision"]==original["revision"]+2
                expect(project_view.get_by_role("button",name=original["title"],exact=True)).to_be_visible()
            assert core_call("get",{"id":terminal["id"]})["record"]==terminal
            page.reload()
            expect(project_view.get_by_role("button",name=lifecycle_nested["title"],exact=True)).to_be_visible()
            print("PASS UX24 SUB-005/006 atomic completion and precise undo "+device)

            # Archive only the parent; keep active descendants available.
            archived_child=make_tree_task("lifecycle_archived_child",{"parent_id":lifecycle_root["id"]})
            archived_child=core_call("archive",{"id":archived_child["id"],"expected_revision":archived_child["revision"],
                "mutation_key":"ux24_lifecycle_child_archive_"+device})["record"]
            page.reload()
            child_before=core_call("get",{"id":lifecycle_child["id"]})["record"]
            nested_before=core_call("get",{"id":lifecycle_nested["id"]})["record"]
            if touch:
                activate(project_view.get_by_role("button",name=lifecycle_root["title"],exact=True))
                activate(edit_form.get_by_role("button",name="Task actions",exact=True))
                activate(edit_form.get_by_role("button",name="Archive task",exact=True))
            else:
                label="Actions for "+lifecycle_root["title"]
                activate(project_view.get_by_role("button",name=label,exact=True))
                activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name="Archive task",exact=True))
            expect(page.get_by_text("Task archived",exact=True)).to_be_visible()
            expect(project_view.get_by_role("button",name=lifecycle_root["title"],exact=True)).to_have_count(0)
            expect(project_view.get_by_role("button",name=lifecycle_nested["title"],exact=True)).to_be_visible()
            expect(project_view.get_by_text("Parent task is not in this view.",exact=True)).not_to_have_count(0)
            assert core_call("get",{"id":lifecycle_child["id"]})["record"]==child_before
            assert core_call("get",{"id":lifecycle_nested["id"]})["record"]==nested_before
            visit("archive",".archive-page")
            activate(page.get_by_role("button",name="Restore "+lifecycle_root["title"],exact=True))
            expect(page.get_by_text("Task restored",exact=True)).to_be_visible()
            visit("project:"+linked_project["id"],".project-view")
            expect(project_view.get_by_role("button",name=lifecycle_nested["title"],exact=True)).to_be_visible()
            expect(project_view.get_by_role("button",name="Collapse subtasks of "+lifecycle_root["title"],exact=True)).to_be_visible()
            assert core_call("get",{"id":lifecycle_child["id"]})["record"]==child_before
            assert core_call("get",{"id":archived_child["id"]})["record"]==archived_child
            print("PASS UX24 SUB-007/008 noncascading archive and restore parent "+device)





            # An empty collection's contextual action must target that exact table.
            table = core_call("create", {"kind":"Collection","title":prefix + " table","area_id":linked_area["id"],
                "mutation_key":"ux24_scope_table_" + device,"data":{"fields":[{"key":"custom_label","label":"Display name","type":"text"}] +
                    [{"key":"extra_" + str(index),"label":"Custom field " + str(index),"type":"text"} for index in range(18)]}})["record"]
            linked_records.append(table)
            visit("collection:" + table["id"], ".collection-detail")
            expect(page.get_by_text("This table is empty", exact=True)).to_be_visible()
            activate(page.get_by_role("button", name="Quick add row",exact=True) if touch else page.locator(".collection-detail").get_by_role("button", name="+ New row", exact=True))
            expect(create_menu).to_have_count(0)
            form = page.get_by_role("dialog", name="Create rows", exact=True)
            row_title = prefix + " row"
            form.get_by_label("Title", exact=True).fill(row_title)
            expect(form.get_by_label("Display name", exact=True)).to_be_visible()
            form.get_by_label("Display name", exact=True).fill("Stored custom value")
            last_field = form.get_by_label("Custom field 17", exact=True)
            last_field.scroll_into_view_if_needed()
            activate(last_field)
            last_field.fill("Last field persisted")
            expect(last_field).to_have_value("Last field persisted")
            expect(form.get_by_role("button", name="Create", exact=True)).to_be_visible()
            activate(form.get_by_role("button", name="Create", exact=True))
            expect(form).to_have_count(0)
            row = next(item for item in core_call("list", {"kind":"CollectionRecord","collection_id":table["id"],"full":True,"limit":50})["items"] if item["title"] == row_title)
            linked_records.append(row)
            assert row["collection_id"] == table["id"] and row["data"]["custom_label"] == "Stored custom value"
            assert row["data"]["extra_17"] == "Last field persisted"
            page.reload()
            expect(page.locator(".collection-detail").get_by_text(row_title, exact=True)).to_be_visible()
            expect(page.locator(".collection-detail").get_by_text("Stored custom value", exact=True)).to_be_visible()
            print("PASS UX24 CREATE-019/SHEET-007 collection row and long form persistence " + device)
            visit("inbox", ".inbox-unified")

            # Search must remain dismissible while waiting for a read-only selection.
            search_trigger=page.get_by_role("button",name="Search workspace",exact=True)
            def open_search():
                activate(search_trigger)
                expect(page.get_by_role("dialog", name="Command palette", exact=True)).to_be_visible()

            open_search()
            palette = page.get_by_role("dialog", name="Command palette", exact=True)
            search = palette.get_by_role("textbox", name="Search all records", exact=True)
            expect(search).to_be_focused()
            results_pane = palette.locator(".command-results")
            announcement = palette.locator('span[aria-live="polite"]')
            for key, title in [("ArrowLeft", "New project"), ("ArrowRight", "New task")]:
                search.press(key)
                expect(results_pane.locator(".is-selected")).to_contain_text(title)
                expect(announcement).to_contain_text(title + ", Create, ")
                expect(search).to_be_focused()
            search.press("ArrowUp")
            assert results_pane.evaluate("node => node.scrollTop > 0")
            search.fill(" ")
            expect(announcement).to_be_empty()
            search.press("ArrowLeft")
            assert search.evaluate("node => node.selectionStart") == 0
            assert results_pane.evaluate("""node => {
                const first = node.querySelector('.command-result.is-selected');
                return node.scrollTop === 0 && first === node.querySelector('.command-result') &&
                    first.getBoundingClientRect().top >= node.getBoundingClientRect().top - 1;
            }""")
            page.keyboard.press("Escape")
            expect(palette).to_have_count(0)
            expect(search_trigger).to_be_focused()
            open_search()
            # More records may outrank the command already chosen with the keyboard.
            delayed_tasks = []
            def hold_tasks(route):
                if route.request.post_data_json.get("kind") == "Task":
                    delayed_tasks.append(route)
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/list", hold_tasks)
            with page.expect_request(lambda r: r.url.endswith("/list") and r.post_data_json.get("kind") == "Task"):
                search.fill("new proj")
            search.press("ArrowUp")
            chosen = palette.locator(".command-result.is-selected").filter(has_text="New project")
            expect(chosen).to_be_in_viewport(ratio=1)
            assert len(delayed_tasks) == 1
            delayed_tasks[0].fulfill(status=200, json={
                "status": "ok", "next_cursor": None,
                "items": [
                    {"id": f"los_{i:032d}", "kind": "Task", "title": f"New project {i}", "data": {}}
                    for i in range(24)
                ],
            })
            expect(results_pane.locator(".command-result").filter(has_text="New project 23")).to_have_count(1)
            page.unroute("**/api/lifeos/v1/list", hold_tasks)
            expect(chosen).to_be_in_viewport(ratio=1)
            assert results_pane.evaluate("node => node.scrollTop > 0")
            search.fill("new project")
            expect(palette.get_by_role("button", name="New project Create", exact=True)).to_be_visible()
            search.press("Enter")
            form = page.get_by_role("dialog", name="Create projects", exact=True)
            expect(form).to_be_visible()
            activate(form.get_by_role("button", name="Cancel", exact=True))
            expect(form).to_have_count(0)

            open_search()
            search.fill(row_title)
            hit = palette.locator(".command-result").filter(has_text=row_title)
            expect(hit).to_be_visible()
            # Let the real HTTP exchange finish first. A pending fetch is now
            # cancelled on close, so hold the already received JSON at the client
            # boundary to exercise a late success as well as the abort signal.
            page.evaluate("""id => {
                const original = window.fetch;
                const gate = window.collectionRead = {count: 0};
                const released = new Promise(resolve => gate.release = resolve);
                gate.restore = () => { window.fetch = original; };
                window.fetch = async (url, options) => {
                    const response = await original.call(window, url, options);
                    if (String(url).endsWith('/api/lifeos/v1/get') &&
                        JSON.parse(options.body).id === id) {
                        gate.count++;
                        gate.signal = options.signal;
                        const payload = await response.json();
                        gate.ready = payload.status === 'ok' && payload.record.id === id;
                        await released;
                        return Response.json(payload, {status: response.status});
                    }
                    return response;
                };
            }""", table["id"])
            try:
                with page.expect_response(lambda response: response.url.endswith("/api/lifeos/v1/get") and response.request.post_data_json.get("id") == table["id"]) as read:
                    activate(hit)
                assert read.value.status == 200
                page.wait_for_function("() => window.collectionRead.ready")
                expect(palette.get_by_role("status",name="Loading record",exact=True)).to_be_visible()
                expect(search).to_be_disabled()
                assert page.evaluate("window.collectionRead.count") == 1
                assert page.evaluate("window.collectionRead.signal.aborted") is False
                activate(palette.get_by_role("button", name="Close command palette", exact=True))
                expect(palette).to_have_count(0)
                expect(search_trigger).to_be_focused()
                page.wait_for_function("() => window.collectionRead.signal.aborted")
            finally:
                page.evaluate("""() => {
                    window.collectionRead.restore();
                    window.collectionRead.release();
                    delete window.collectionRead;
                }""")
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            expect(page.locator(".editor-modal")).to_have_count(0)
            expect(page.locator(".inbox-unified")).to_be_visible()
            open_search()
            search.fill(row_title)
            activate(palette.locator(".command-result").filter(has_text=row_title))
            expect(palette).to_have_count(0)
            form = page.get_by_role("dialog", name="Edit rows", exact=True)
            expect(form.get_by_label("Title", exact=True)).to_have_value(row_title)
            activate(form.get_by_role("button", name="Cancel", exact=True))
            expect(form).to_have_count(0)
            recent_reads = []
            def watch_search_sources(request):
                if request.url.endswith("/api/lifeos/v1/list"):
                    recent_reads.append(request.post_data_json.get("kind"))
            page.on("request", watch_search_sources)
            open_search()
            expect(palette.get_by_text("Recent",exact=True)).to_be_visible()
            expect(palette.locator(".command-result").filter(has_text=row_title)).to_be_visible()
            page.remove_listener("request", watch_search_sources)
            assert "CollectionRecord" not in recent_reads and "JournalEntry" not in recent_reads
            search.fill("Synthetic")
            categories=palette.get_by_role("group",name="Search category",exact=True)
            activate(categories.get_by_role("button",name="Tasks",exact=True))
            expect(palette.locator(".command-result-copy > span").filter(has_text=__import__("re").compile("^Synthetic root task$"))).to_be_visible()
            expect(palette.locator(".command-result-copy > span").filter(has_text=__import__("re").compile("^Synthetic project$"))).to_have_count(0)
            activate(categories.get_by_role("button",name="Projects",exact=True))
            expect(palette.locator(".command-result-copy > span").filter(has_text=__import__("re").compile("^Synthetic project$"))).to_be_visible()
            expect(palette.locator(".command-result-copy > span").filter(has_text=__import__("re").compile("^Synthetic root task$"))).to_have_count(0)
            page.keyboard.press("Escape")
            expect(palette).to_have_count(0)
            print("PASS UX24 NAV-008 search commands, categories, recents, records, focus and cancelled read " + device)

            # Cold catalog failure must leave unrelated sources discoverable.
            def fail_project_catalog(route):
                if route.request.post_data_json.get("kind") == "Project":
                    route.fulfill(status=200, json={"status":"error","error":{"code":"NETWORK_UNKNOWN"}})
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/list", fail_project_catalog)
            page.reload()
            expect(page.locator(".inbox-unified")).to_be_visible()
            if touch:
                activate(primary.get_by_role("button", name="Browse", exact=True))
                surface = page.locator(".browse-page")
                expect(surface.get_by_role("button", name="Retry workspace list", exact=True)).to_be_visible()
                expect(surface.get_by_role("button",name=linked_area["title"],exact=True)).to_be_visible()
            else:
                surface = primary
                expect(surface.get_by_role("button", name="Retry workspace list", exact=True)).to_be_visible()
                areas = primary.get_by_role("button", name="Areas", exact=True)
                if areas.get_attribute("aria-expanded") != "true":
                    activate(areas)
                expect(surface.get_by_role("button", name=linked_area["title"], exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/list", fail_project_catalog)
            activate(surface.get_by_role("button", name="Retry workspace list", exact=True))
            expect(surface.get_by_role("button", name="Retry workspace list", exact=True)).to_have_count(0)
            if touch:
                activate(primary.get_by_role("button", name="Inbox", exact=True))
                expect(page.locator(".inbox-unified")).to_be_visible()
            print("PASS UX24 NAV-015 partial cold catalog and explicit retry " + device)

            if touch:
                # The tablet uses the compact desktop rail at 768px and a
                # normal desktop sidebar at 1024px, but interaction stays touch.
                for width, height in ((768,1024),(1024,768)):
                    page.set_viewport_size({"width":width,"height":height})
                    rail = page.locator(".sidebar")
                    expect(rail).to_be_visible()
                    expect(primary).not_to_be_visible()
                    for route, label, selector in (("today","Today",".today-page"),("week","Week",".week-view"),
                            ("calendar","Calendar",".calendar-view"),("tasks","Filters & Labels",".task-list-view"),
                            ("home","Overview",".overview-greeting"),
                            ("finance","Finance",".data-view"),("habits","Habits",".habits"),
                            ("journal","Notes",".journal-list")):
                        activate(rail.get_by_role("button",name=label,exact=True))
                        expect(page.locator(selector).first).to_be_visible()
                        assert page.url.endswith("#"+route)
                        if route=="journal":
                            page.get_by_role("button",name="Exit notes",exact=True).click()
                            expect(rail).to_be_visible()
                    areas = rail.get_by_role("button", name="Areas", exact=True)
                    if areas.get_attribute("aria-expanded") != "true":
                        activate(areas)
                    group = rail.locator("#sidebar-group-areas")
                    area_button = group.get_by_role("button", name=linked_area["title"], exact=True)
                    expect(area_button.locator("span:not(.icon)").last).to_be_visible()
                    assert area_button.evaluate("el => { const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1; }")
                    activate(area_button)
                    expect(page.locator(".area-detail")).to_be_visible()
                    for route,label,selector in (
                            ("archive","Archive",".archive-page"),("completed","Completed",'section[aria-label="Completed tasks"]'),
                            ("activity","Activity",'section[aria-label="Recent changes"]')):
                        more = rail.get_by_role("button",name="More",exact=True)
                        if more.get_attribute("aria-expanded") != "true":
                            activate(more)
                        activate(rail.locator(".sidebar-more").get_by_role("button",name=label,exact=True))
                        expect(page.locator(selector).first).to_be_visible()
                        assert page.url.endswith("#"+route)
                    more = rail.get_by_role("button",name="More",exact=True)
                    if more.get_attribute("aria-expanded") != "true":
                        activate(more)
                    expect(rail.get_by_role("link",name="Telegram settings",exact=True)).to_be_visible()
                    activate(more)
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                page.set_viewport_size({"width":390,"height":844})
                expect(primary).to_be_visible()
                visit("inbox", ".inbox-unified")
                print("PASS UX24 NAV-016 tablet portrait/landscape navigation touch")




            # Section archive is a reversible change to the Section only.
            visit("project:"+project_record["id"],".project-view")
            lane=page.locator('.task-section[data-section-key="'+saved_section["id"]+'"]')
            expect(lane.get_by_role("button",name=task_title,exact=True)).to_be_visible()
            empty_section=core_call("create",{"kind":"Section","title":prefix+" empty archive section",
                "mutation_key":"ux24_empty_archive_"+device,
                "data":{"scope_type":"project","scope_id":project_record["id"],"position":1000}})["record"]
            linked_records.append(empty_section)
            page.reload()

            def lose_section_receipt(operation, record):
                requests=[]
                def handler(route):
                    args=route.request.post_data_json
                    if args.get("id")!=record["id"]:
                        route.continue_()
                        return
                    requests.append(args)
                    if len(requests)==1:
                        committed=route.fetch().json()
                        assert committed["status"]=="ok",committed
                        route.fulfill(status=200,json={"unexpected":True})
                    else:
                        route.continue_()
                pattern="**/api/lifeos/v1/"+operation
                page.route(pattern,handler)
                return pattern,handler,requests

            def replay_section_receipt(record, fault):
                pattern,handler,requests=fault
                retry=page.locator(".notice button").filter(has_text="Retry")
                expect(retry).to_be_visible()
                activate(retry)
                expect(retry).to_have_count(0)
                page.unroute(pattern,handler)
                assert len(requests)==2 and requests[0]==requests[1],requests

            def archive_section(record, lose=False):
                label="Actions for section "+record["title"]
                section_lane=page.locator('.task-section[data-section-key="'+record["id"]+'"]')
                activate(section_lane.get_by_role("button",name=label,exact=True))
                activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name="Archive section",exact=True))
                confirmation=page.get_by_role("form",name="Archive section",exact=True)
                expect(confirmation).to_be_visible()
                activate(confirmation.get_by_role("button",name="Cancel",exact=True))
                expect(confirmation).to_have_count(0)
                assert core_call("get",{"id":record["id"]})["record"]==record
                activate(section_lane.get_by_role("button",name=label,exact=True))
                activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name="Archive section",exact=True))
                fault=lose_section_receipt("archive",record) if lose else None
                activate(confirmation.get_by_role("button",name="Archive section",exact=True))
                expect(section_lane).to_have_count(0)
                if fault:
                    visit("archive",".archive-page")
                    expect(page.get_by_role("button",name="Restore section "+record["title"],exact=True)).to_be_disabled()
                    replay_section_receipt(record,fault)
                    visit("project:"+project_record["id"],".project-view")
                archived=core_call("get",{"id":record["id"]})["record"]
                assert archived["archived_at"] and archived["revision"]==record["revision"]+1

            member_before=core_call("get",{"id":task["id"]})["record"]
            saved_section=core_call("get",{"id":saved_section["id"]})["record"]
            archive_section(empty_section,lose=True)
            archive_section(saved_section)
            expect(page.locator(".project-view").get_by_role("button",name=task_title,exact=True)).to_be_visible()
            assert core_call("get",{"id":task["id"]})["record"]==member_before
            page.reload()
            expect(lane).to_have_count(0)
            activate(page.locator(".project-view").get_by_role("button",name=task_title,exact=True))
            expect(edit_form).to_be_visible()
            description = option("Description")
            description.get_by_placeholder("Add details").fill("Edited while section archived")
            save_property(description)
            close_detail()
            member_edited=core_call("get",{"id":task["id"]})["record"]
            assert member_edited["data"]["section_id"]==saved_section["id"]
            assert member_edited["data"]["description"]=="Edited while section archived"
            visit("archive",".archive-page")
            for archived_section in [empty_section,saved_section]:
                restore_button=page.get_by_role("button",name="Restore section "+archived_section["title"],exact=True)
                expect(restore_button).to_be_visible()
                fault=lose_section_receipt("restore",archived_section) if archived_section["id"]==empty_section["id"] else None
                activate(restore_button)
                expect(restore_button).to_have_count(0)
                if fault:
                    visit("project:"+project_record["id"],".project-view")
                    restored_lane=page.locator('.task-section[data-section-key="'+archived_section["id"]+'"]')
                    expect(restored_lane.get_by_role("button",name="Actions for section "+archived_section["title"],exact=True)).to_be_disabled()
                    replay_section_receipt(archived_section,fault)
                    visit("archive",".archive-page")
                assert not core_call("get",{"id":archived_section["id"]})["record"]["archived_at"]
            visit("project:"+project_record["id"],".project-view")
            expect(lane.get_by_role("button",name=task_title,exact=True)).to_be_visible()
            page.reload()
            expect(lane.get_by_role("button",name=task_title,exact=True)).to_be_visible()
            assert core_call("get",{"id":task["id"]})["record"]==member_edited
            print("PASS UX24 SEC-012/013/018 archive empty and nonempty section, restore grouping "+device)

            # A committed successor with a lost receipt must be replayed, not recreated.
            repeat_title=prefix+" repeat receipt"
            repeat_fixture=core_call("create",{"kind":"Task","title":repeat_title,
                "project_id":project_record["id"],"mutation_key":"ux24_repeat_fixture_"+device,
                "data":{"status":"todo","repeat":"weekly","due_date":"2027-01-31",
                        "scheduled_at":"2027-01-29T12:00:00.000Z","scheduled_has_time":False}})["record"]
            linked_records.append(repeat_fixture)
            page.reload()
            repeated_requests=[]
            committed_receipt=[]
            def lose_repeat_receipt(route):
                args=route.request.post_data_json
                if args.get("id")!=repeat_fixture["id"]:
                    route.continue_()
                    return
                repeated_requests.append(args)
                if len(repeated_requests)==1:
                    committed=route.fetch().json()
                    assert committed["status"]=="ok",committed
                    committed_receipt.append(committed)
                    route.fulfill(status=200,json={"unexpected":True})
                else:
                    replay=route.fetch().json()
                    assert replay["status"]=="ok" and replay["replayed"] is True,replay
                    assert replay["records"]==committed_receipt[0]["records"],replay
                    route.fulfill(status=200,json=replay)
            page.route("**/api/lifeos/v1/complete_tree",lose_repeat_receipt)
            activate(page.get_by_role("button",name="Complete "+repeat_title,exact=True))
            retry=page.locator(".notice").get_by_role("button",name="Retry",exact=True)
            expect(retry).to_be_visible()
            assert core_call("get",{"id":repeat_fixture["id"]})["record"]["data"]["status"]=="done"
            before_retry=core_call("list",{"kind":"Task","project_id":project_record["id"],"query":repeat_title,"full":True,"limit":50})["items"]
            assert len(before_retry)==2,before_retry
            assert len(committed_receipt)==1 and len(committed_receipt[0]["records"])==2
            activate(retry)
            expect(page.get_by_text("Task completed",exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/complete_tree",lose_repeat_receipt)
            assert len(repeated_requests)==2 and repeated_requests[0]==repeated_requests[1]
            assert repeated_requests[0]["legacy_zone"]==page.evaluate("Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'")
            repeated=core_call("list",{"kind":"Task","project_id":project_record["id"],"query":repeat_title,"full":True,"limit":50})["items"]
            assert len(repeated)==2,repeated
            assert {item["id"] for item in before_retry}=={item["id"] for item in repeated}
            next_occurrence=next(item for item in repeated if item["id"]!=repeat_fixture["id"])
            linked_records.append(next_occurrence)
            assert next_occurrence["data"]["status"]=="todo" and next_occurrence["data"]["due_date"]=="2027-02-07"
            assert next_occurrence["data"]["scheduled_at"]=="2027-02-05T12:00:00.000Z"
            assert core_call("get",{"id":repeat_fixture["id"]})["record"]["data"]["status"]=="done"
            page.reload()
            expect(page.get_by_role("button",name="Complete "+repeat_title,exact=True)).to_have_count(1)
            print("PASS UX24 TASK-009/023 next recurrence exactly once after lost receipt "+device)

            # Stage II remaining coverage: use an isolated project so ranks and
            # identical names cannot interfere with other acceptance fixtures.
            order_project=core_call("create",{"kind":"Project","title":prefix+" order project",
                "mutation_key":"ux24_order_project_"+device})["record"]
            linked_records.append(order_project)
            def order_section(suffix, position=500000):
                data={"scope_type":"project","scope_id":order_project["id"]}
                if position is not None:
                    data["position"]=position
                record=core_call("create",{"kind":"Section","title":prefix+" "+suffix,
                    "mutation_key":"ux24_order_section_"+suffix.replace(" ","_")+"_"+device,"data":data})["record"]
                linked_records.append(record)
                return record
            def fixture_task(suffix,data=None,project_id=order_project["id"],title=None):
                args={"kind":"Task","title":title or prefix+" "+suffix,
                    "mutation_key":"ux24_rest_"+suffix.replace(" ","_")+"_"+device,"data":data or {}}
                if project_id:
                    args["project_id"]=project_id
                record=core_call("create",args)["record"]
                linked_records.append(record)
                return record
            def task_row(record,within=None):
                container=within or page
                return container.locator('.task-row[data-task-id="'+record["id"]+'"]')
            def section_lane(record):
                return page.locator('.task-section[data-section-key="'+record["id"]+'"]')
            def section_action(record,action):
                label="Actions for section "+record["title"]
                activate(section_lane(record).get_by_role("button",name=label,exact=True))
                activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name=action,exact=True))
            def row_action(record,action):
                label="Actions for "+record["title"]
                if touch:
                    expect(task_row(record).get_by_role("button",name=label,exact=True)).not_to_be_visible()
                    activate(task_row(record).get_by_role("button",name=record["title"],exact=True))
                    activate(edit_form.get_by_role("button",name="Task actions",exact=True))
                    activate(edit_form.get_by_role("group",name="Task actions",exact=True).get_by_role("button",name=action,exact=True))
                    expect(edit_form).to_have_count(0)
                else:
                    activate(task_row(record).get_by_role("button",name=label,exact=True))
                    activate(page.get_by_role("group",name=label,exact=True).get_by_role("button",name=action,exact=True))

            rank_a=order_section("A rank")
            rank_b=order_section("B rank")
            rank_c=order_section("C rank",None)
            root_order=fixture_task("rank root",{"section_id":rank_a["id"],"position":10})
            child_order=fixture_task("rank child",{"parent_id":root_order["id"]})
            first_order=fixture_task("rank first",{"section_id":rank_b["id"],"position":10})
            second_order=fixture_task("rank second",{"section_id":rank_b["id"],"position":10})
            visit("project:"+order_project["id"],".project-view")
            expect(section_lane(rank_c)).to_be_visible()
            section_action(rank_c,"Move up")
            expect(page.get_by_text("Section order saved",exact=True)).to_be_visible()
            def section_ids():
                return page.locator(".project-view .task-section").evaluate_all("nodes => nodes.map(n => n.dataset.sectionKey)")
            assert [value for value in section_ids() if value!="unsectioned"]==[rank_a["id"],rank_c["id"],rank_b["id"]]
            page.reload()
            expect(section_lane(rank_c)).to_be_visible()
            assert [value for value in section_ids() if value!="unsectioned"]==[rank_a["id"],rank_c["id"],rank_b["id"]]
            # Rename a collapsed section, then move the whole tree into it using
            # the same menu action that is available to touch and keyboard users.
            activate(section_lane(rank_b).get_by_role("button",name=rank_b["title"],exact=True))
            expect(section_lane(rank_b).get_by_role("button",name=rank_b["title"],exact=True)).to_have_attribute("aria-expanded","false")
            section_action(rank_b,"Rename section")
            rename_form=page.get_by_role("form",name="Rename section",exact=True)
            rank_name=rank_b["title"]+" renamed"
            rename_form.get_by_label("Section name",exact=True).fill(rank_name)
            activate(rename_form.get_by_role("button",name="Save",exact=True))
            expect(rename_form).to_have_count(0)
            rank_b=core_call("get",{"id":rank_b["id"]})["record"]
            assert rank_b["title"]==rank_name
            expect(section_lane(rank_b).get_by_role("button",name=rank_name,exact=True)).to_have_attribute("aria-expanded","false")
            row_action(root_order,"Move to "+rank_name)
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            for item in (root_order,child_order):
                assert core_call("get",{"id":item["id"]})["record"]["data"]["section_id"]==rank_b["id"]
            activate(section_lane(rank_b).get_by_role("button",name=rank_name,exact=True))
            expect(task_row(child_order,section_lane(rank_b))).to_be_visible()
            row_action(root_order,"Move task up")
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            row_action(root_order,"Move to Unsectioned")
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            for item in (root_order,child_order):
                assert core_call("get",{"id":item["id"]})["record"]["data"].get("section_id") is None
            # Empty destination is a genuine available target.
            row_action(root_order,"Move to "+rank_c["title"])
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            expect(task_row(child_order,section_lane(rank_c))).to_be_visible()
            page.reload()
            expect(task_row(child_order,section_lane(rank_c))).to_be_visible()
            # Alternate display order must never rewrite any rank or parent.
            rank_records=[root_order,child_order,first_order,second_order]
            rank_snapshot=[core_call("get",{"id":item["id"]})["record"] for item in rank_records]
            project_option("Title","Sorting")
            expect(page.get_by_text("Return to manual order to reorder tasks and sections.",exact=True)).to_be_visible()
            expect(page.locator(".project-view .task-order-handle")).to_have_count(0)
            ids=section_lane(rank_b).locator(".task-row[data-task-id]").evaluate_all("nodes => nodes.map(n => n.dataset.taskId)")
            assert ids==[first_order["id"],second_order["id"]],ids
            if touch:
                activate(task_row(first_order).get_by_role("button",name=first_order["title"],exact=True))
                activate(edit_form.get_by_role("button",name="Task actions",exact=True))
                expect(edit_form.get_by_role("button",name="Move task down",exact=True)).to_have_count(0)
                expect(edit_form.get_by_role("button",name="Move to Unsectioned",exact=True)).to_have_count(0)
                close_detail()
            project_option("Manual order","Sorting")
            if touch:
                expect(page.locator(".project-view .task-order-handle")).to_have_count(0)
                expect(page.locator(".project-view .is-touch-order").first).to_be_visible()
            else:
                expect(page.locator(".project-view .task-order-handle").first).to_be_visible()
            assert [core_call("get",{"id":item["id"]})["record"] for item in rank_records]==rank_snapshot
            print("PASS UX24 SEC-004/006/007/008/009/016 collapsed rename, rank movement and visual sort "+device)

            # Move the second visible root before the first. On the touch
            # context use actual Chromium touch events, never mouse emulation.
            roots=section_lane(rank_b).locator(".task-order-root")
            expect(roots).to_have_count(2)
            before_drag=section_lane(rank_b).locator(".task-row[data-task-id]").evaluate_all("nodes => nodes.map(n => n.dataset.taskId)")
            handle=roots.last.locator(".task-row-title" if touch else ".task-order-handle").first
            expect(handle).to_be_enabled()
            if touch:
                # Geometric visibility alone is not enough: fixed navigation
                # can cover a row that is inside the layout viewport. Bring
                # both adjacent roots into the usable viewport together.
                section_lane(rank_b).locator(".section-rows").evaluate(
                    "el => el.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'})"
                )
            else:
                handle.scroll_into_view_if_needed()
                roots.first.scroll_into_view_if_needed()
            points=roots.evaluate_all("""rows => {
                const point = el => {
                    const r = el.getBoundingClientRect();
                    const x = r.left + r.width / 2, y = r.top + r.height / 2;
                    const hit = document.elementFromPoint(x, y);
                    return {x, y, receivesPointer: el.contains(hit),
                        hit: hit?.outerHTML.slice(0, 180) ?? null, rect: r.toJSON()};
                };
                return {source: point(rows[1].querySelector('.task-order-handle') || rows[1].querySelector('.task-row-title')),
                    target: point(rows[0]), viewport: {width: innerWidth, height: innerHeight}};
            }""")
            source,target=points["source"],points["target"]
            assert source["receivesPointer"] and target["receivesPointer"], points
            sx,sy=source["x"],source["y"]
            tx,ty=target["x"],target["y"]
            if touch:
                long_press_drag(page,handle,roots.first,page.locator(".task-order-overlay"))
                expect(page.locator(".mobile-task-view")).to_have_count(0)
            else:
                page.mouse.move(sx,sy)
                page.mouse.down()
                page.mouse.move(sx+10,sy,steps=4)
                expect(page.locator(".task-order-overlay")).to_be_visible()
                page.mouse.move(tx,ty,steps=12)
                page.mouse.up()
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            page.reload()
            expect(section_lane(rank_b).locator(".task-order-root")).to_have_count(2)
            assert section_lane(rank_b).locator(".task-row[data-task-id]").evaluate_all("nodes => nodes.map(n => n.dataset.taskId)")==list(reversed(before_drag))
            print("PASS UX24 SEC-010 native drag and menu alternative "+device)

            # Equal ranks force a multi-write section rebalance. Lose the
            # second receipt after Core commits; retry must replay that key.
            rank_sections=[rank_a,rank_b,rank_c]
            for item in rank_sections:
                current=core_call("get",{"id":item["id"]})["record"]
                assert core_call("update",{"id":current["id"],"expected_revision":current["revision"],
                    "mutation_key":"ux24_dense_"+device+"_"+current["id"],"data":{"position":500000}})["status"]=="ok"
            page.reload()
            expect(section_lane(rank_c)).to_be_visible()
            rank_requests=[]
            rank_ids={item["id"] for item in rank_sections}
            def lose_rank_receipt(route):
                args=route.request.post_data_json
                if args.get("id") not in rank_ids or "position" not in args.get("data",{}):
                    route.continue_()
                    return
                rank_requests.append(args)
                if len(rank_requests)==2:
                    assert route.fetch().json()["status"]=="ok"
                    route.fulfill(status=200,json={"unexpected":True})
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/update",lose_rank_receipt)
            section_action(rank_c,"Move up")
            expect(page.get_by_text("Section change not confirmed (1/3 writes confirmed). Retry the original request.",exact=True)).to_be_visible()
            activate(page.locator(".notice").get_by_role("button",name="Retry",exact=True))
            expect(page.get_by_text("Section order saved",exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/update",lose_rank_receipt)
            assert len(rank_requests)==4 and rank_requests[1]==rank_requests[2],rank_requests
            assert len({args["mutation_key"] for args in rank_requests})==3
            page.reload()
            expect(section_lane(rank_c)).to_be_visible()
            assert [value for value in section_ids() if value!="unsectioned"]==[rank_a["id"],rank_c["id"],rank_b["id"]]
            print("PASS UX24 SEC-017 lost mid-rebalance receipt replays exact write "+device)

            # Legacy conversion is blocked under a filter, then resumes the
            # original create after its response is lost.
            legacy_title=prefix+" legacy group"
            legacy=fixture_task("legacy task",{"section":legacy_title})
            page.reload()
            legacy_lane=page.locator('.task-section[data-section-key="legacy:'+legacy_title+'"]')
            expect(legacy_lane).to_be_visible()
            project_option("todo","Filter by status")
            expect(legacy_lane.get_by_role("button",name="Save section",exact=True)).to_be_disabled()
            expect(page.get_by_text("Clear filters to change task or section order.",exact=True)).to_be_visible()
            project_option("All statuses","Filter by status")
            legacy_requests=[]
            def lose_legacy_create(route):
                args=route.request.post_data_json
                if args.get("kind")!="Section" or args.get("title")!=legacy_title:
                    route.continue_()
                    return
                legacy_requests.append(args)
                if len(legacy_requests)==1:
                    committed=route.fetch().json()
                    assert committed["status"]=="ok",committed
                    route.fulfill(status=200,json={"unexpected":True})
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/create",lose_legacy_create)
            activate(legacy_lane.get_by_role("button",name="Save section",exact=True))
            retry=page.locator(".notice").get_by_role("button",name="Retry",exact=True)
            expect(retry).to_be_visible()
            visit("inbox",".inbox-unified")
            expect(retry).to_be_visible()
            activate(retry)
            expect(page.get_by_text("Section saved",exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/create",lose_legacy_create)
            assert len(legacy_requests)==2 and legacy_requests[0]==legacy_requests[1]
            converted=core_call("get",{"id":legacy["id"]})["record"]
            assert not converted["data"].get("section") and converted["data"]["section_id"]
            converted_section=core_call("get",{"id":converted["data"]["section_id"]})["record"]
            linked_records.append(converted_section)
            assert converted_section["data"]["scope_id"]==order_project["id"]
            visit("project:"+order_project["id"],".project-view")
            expect(task_row(legacy,section_lane(converted_section))).to_be_visible()
            print("PASS UX24 SEC-014/015 legacy conversion and filtered guard "+device)

            # Explicit creation and rename from area and subject scope.
            for route,selector,scope_type,scope_id,menu_label in (
                ("inbox",".inbox-unified","global",None,"Inbox options"),
                ("area:"+linked_area["id"],".area-detail","area",linked_area["id"],"Area options"),
                ("subject:"+subject["id"],".subject-view","subject",subject["id"],"Subject options"),
            ):
                visit(route,selector)
                expect(page.locator(selector).get_by_role("button",name="Add section",exact=True)).to_have_count(0)
                trigger=page.locator(".header").get_by_role("button",name=menu_label,exact=True)
                activate(trigger)
                activate(page.get_by_role("group",name=menu_label,exact=True).get_by_role("button",name="Add section",exact=True))
                section_form=page.get_by_role("form",name="Create section",exact=True)
                name=prefix+" "+scope_type+" section"
                section_form.get_by_label("Section name",exact=True).fill(name)
                activate(section_form.get_by_role("button",name="Save",exact=True))
                expect(section_form).to_have_count(0)
                matches=core_call("list",{"kind":"Section","query":name,"full":True,"limit":50})["items"]
                section_created=next(row for row in matches if row["title"]==name)
                linked_records.append(section_created)
                assert section_created["data"]["scope_type"]==scope_type and section_created["data"].get("scope_id")==scope_id
                section_action(section_created,"Rename section")
                section_form=page.get_by_role("form",name="Rename section",exact=True)
                section_form.get_by_label("Section name",exact=True).fill(name+" renamed")
                activate(section_form.get_by_role("button",name="Save",exact=True))
                expect(section_form).to_have_count(0)
                page.reload()
                expect(section_lane(section_created).get_by_role("button",name=name+" renamed",exact=True)).to_be_visible()
            print("PASS UX24 SEC-001/005 global, area and subject section creation and rename "+device)

            # Duplicate titles are disambiguated by record identity. Property
            # cancellation discards its draft; it must never affect another task.
            same_title=prefix+" одинаковое название"
            twin_a=fixture_task("twin a",{"description":"first record"},title=same_title)
            twin_b=fixture_task("twin b",{"description":"second record"},title=same_title)
            visit("project:"+order_project["id"],".project-view")
            for twin, draft in ((twin_a, "draft one"), (twin_b, "draft two")):
                activate(task_row(twin).get_by_role("button", name=same_title, exact=True))
                name_form = name_editor()
                name_form.get_by_role("textbox", name="Task name", exact=True).fill(prefix+" "+draft)
                activate(name_form.get_by_role("button", name="Cancel", exact=True))
                expect(name_form).to_have_count(0)
                close_detail()
                assert core_call("get", {"id": twin["id"]})["record"] == twin
            activate(task_row(twin_a).get_by_role("button",name=same_title,exact=True))
            name_form = name_editor()
            expect(name_form.get_by_role("textbox",name="Task name",exact=True)).to_have_value(same_title)
            long_title=("Длинная задача <tag> "+prefix+" ")*7+"@literal"
            assert len(long_title)<300
            name_form.get_by_role("textbox", name="Task name", exact=True).fill(long_title)
            save_property(name_form, title=True)
            status_panel = option("Status")
            status_panel.get_by_role("combobox", name="Status", exact=True).fill("reviewing")
            save_property(status_panel)
            description = option("Description")
            description.get_by_placeholder("Add details").fill("<img src=x onerror=alert(1)>\nОписание")
            save_property(description)
            close_detail()
            edited_twin=core_call("get",{"id":twin_a["id"]})["record"]
            assert edited_twin["title"]==long_title and edited_twin["data"]["description"]=="<img src=x onerror=alert(1)>\nОписание"
            assert edited_twin["data"]["status"]=="reviewing"
            assert core_call("get",{"id":twin_b["id"]})["record"]==twin_b
            activate(task_row(twin_b).get_by_role("button",name=same_title,exact=True))
            name_form = name_editor()
            expect(name_form.get_by_role("textbox",name="Task name",exact=True)).to_have_value(same_title)
            name_form.get_by_role("textbox",name="Task name",exact=True).fill(prefix+" draft two")
            save_property(name_form, title=True)
            close_detail()
            assert core_call("get",{"id":twin_b["id"]})["record"]["title"]==prefix+" draft two"
            page.reload()
            expect(task_row(twin_a).get_by_role("button",name=long_title,exact=True)).to_be_visible()
            print("PASS UX24 TASK-026/027/029 record identity, literal title and isolated drafts "+device)

            # Filter criteria are intersected; cancelled tasks remain accessible
            # explicitly and may be reactivated from their own inspector.
            # Match the browser's local day, including the hours around UTC midnight.
            today,yesterday=page.evaluate("""() => {
                const day = new Date();
                const localDate = () => [day.getFullYear(), day.getMonth()+1, day.getDate()]
                    .map(n => String(n).padStart(2, '0')).join('-');
                const today = localDate();
                day.setDate(day.getDate()-1);
                return [today,localDate()];
            }""")
            tag="ux24-"+device+"-work"
            filter_due=fixture_task("criteria due",{"status":"doing","priority":"high","labels":tag,"due_date":today,"description":"Уникальная документация"})
            filter_planned=fixture_task("criteria planned",{"status":"doing","priority":"high","labels":tag+"shop","scheduled_at":today+"T12:00:00.000Z"})
            filter_late=fixture_task("criteria late",{"status":"doing","priority":"low","labels":tag,"due_date":yesterday})
            filter_none=fixture_task("criteria no date",{"status":"todo"},project_id=None)
            cancelled=fixture_task("criteria cancelled",{"status":"todo","labels":tag})
            visit("project:"+order_project["id"],".project-view")
            # These fixtures were inserted through Core, outside React's
            # mutation/cache invalidation path. A same-hash visit is not a read.
            page.reload()
            expect(task_row(cancelled)).to_be_visible()
            activate(task_row(cancelled).get_by_role("button",name=cancelled["title"],exact=True))
            status_panel = option("Status")
            status_panel.get_by_role("combobox", name="Status", exact=True).fill("cancelled")
            save_property(status_panel)
            close_detail()
            expect(task_row(cancelled)).to_have_count(0)
            assert core_call("get",{"id":cancelled["id"]})["record"]["data"]["status"]=="cancelled"
            visit("completed",".header h1")
            expect(page.locator(".header h1")).to_have_text("Completed")
            expect(page.get_by_role("region",name="Completed tasks",exact=True)).to_be_visible()
            expect(page.get_by_role("heading",name="Completed tasks",exact=True)).to_have_count(0)
            expect(task_row(cancelled)).to_have_count(0)
            visit("tasks",".filters-page")
            panel=page.locator(".filters-page")
            text_field=panel.get_by_label("Filter task text",exact=True)
            mode_field=panel.get_by_label("Filter",exact=True)
            label_field=panel.get_by_label("Label",exact=True)
            project_field=panel.get_by_label("Project",exact=True)
            status_field=panel.get_by_label("Task status",exact=True)
            priority_field=panel.get_by_label("Task priority",exact=True)
            clear_criteria=panel.get_by_role("button",name="Clear saved-filter criteria",exact=True)
            activate(clear_criteria)
            text_field.fill(prefix+" criteria")
            def visible_filter_ids():
                return set(panel.locator(".task-row[data-task-id]").evaluate_all("nodes => nodes.map(n => n.dataset.taskId)"))
            def check_filter(items):
                expected={row["id"] for row in items}
                expect(panel.locator(".task-row[data-task-id]")).to_have_count(len(expected))
                for item in items:
                    expect(task_row(item,panel)).to_be_visible()
                assert visible_filter_ids()==expected
            check_filter([filter_due,filter_planned,filter_late,filter_none])
            text_field.fill("УНИКАЛЬНАЯ ДОКУМЕНТАЦИЯ")
            check_filter([filter_due])
            text_field.fill(prefix+" criteria")
            mode_field.select_option("today")
            check_filter([filter_due,filter_planned])
            mode_field.select_option("scheduled")
            check_filter([filter_planned])
            mode_field.select_option("deadline")
            check_filter([filter_due,filter_late])
            mode_field.select_option("overdue")
            check_filter([filter_late])
            mode_field.select_option("undated")
            check_filter([filter_none])
            mode_field.select_option("all")
            project_field.select_option(order_project["id"])
            label_field.select_option(tag)
            status_field.select_option("doing")
            priority_field.select_option("high")
            check_filter([filter_due])
            priority_field.select_option("")
            check_filter([filter_due,filter_late])
            priority_field.select_option("high")
            mode_field.select_option("deadline")
            check_filter([filter_due])
            print("PASS UX24 FILTER-001/002/003/004 text, exact criteria and date modes "+device)

            saved_name=prefix+" saved criteria"
            saved=panel.get_by_role("region",name="Saved filters",exact=True)
            activate(panel.get_by_role("button",name="Save current filter",exact=True))
            saved.get_by_label("Filter name",exact=True).fill(saved_name)
            activate(saved.get_by_role("button",name="Save filter",exact=True))
            expect(saved.get_by_role("button",name=saved_name,exact=True)).to_be_visible()
            activate(panel.get_by_role("button",name="Save current filter",exact=True))
            saved.get_by_label("Filter name",exact=True).fill(saved_name)
            activate(saved.get_by_role("button",name="Save filter",exact=True))
            expect(page.get_by_text("A saved filter already uses this name.",exact=True)).to_be_visible()
            saved.get_by_label("Filter name",exact=True).fill("")
            activate(saved.get_by_role("button",name="Rename filter "+saved_name,exact=True))
            rename_filter=saved.get_by_role("form",name="Rename filter "+saved_name,exact=True)
            rename_filter.get_by_label("New filter name",exact=True).fill(saved_name+" new")
            activate(rename_filter.get_by_role("button",name="Cancel",exact=True))
            expect(saved.get_by_role("button",name=saved_name,exact=True)).to_be_visible()
            activate(saved.get_by_role("button",name="Rename filter "+saved_name,exact=True))
            rename_filter.get_by_label("New filter name",exact=True).fill(saved_name+" renamed")
            activate(rename_filter.get_by_role("button",name="Save name",exact=True))
            saved_name+=" renamed"
            expect(saved.get_by_role("button",name=saved_name,exact=True)).to_be_visible()
            # Update criteria without recreating the saved identity or losing its name.
            priority_field.select_option("low")
            check_filter([filter_late])
            sort_filter=panel.get_by_label("Sort tasks",exact=True)
            sort_filter.select_option("deadline")
            activate(saved.get_by_role("button",name="Update criteria for "+saved_name,exact=True))
            page.reload()
            activate(saved.get_by_role("button",name=saved_name,exact=True))
            expect(priority_field).to_have_value("low")
            expect(sort_filter).to_have_value("deadline")
            check_filter([filter_late])
            priority_field.select_option("high")
            check_filter([filter_due])
            activate(saved.get_by_role("button",name="Update criteria for "+saved_name,exact=True))
            activate(saved.get_by_role("button",name="Pin "+saved_name,exact=True))
            expect(saved.get_by_role("button",name="Unpin "+saved_name,exact=True)).to_be_visible()
            page.reload()
            expect(saved.get_by_role("button",name="Unpin "+saved_name,exact=True)).to_be_visible()
            visit("inbox",".inbox-unified")
            if touch:
                activate(primary.get_by_role("button",name="Favorites",exact=True))
                nav=page.get_by_role("region",name="Favorites",exact=True)
            else:
                nav=primary
            activate(nav.get_by_role("button",name="Open filter "+saved_name,exact=True))
            expect(panel).to_be_visible()
            check_filter([filter_due])
            expect(text_field).to_have_value(prefix+" criteria")
            visit("inbox",".inbox-unified")
            open_search()
            palette=page.get_by_role("dialog",name="Command palette",exact=True)
            palette.get_by_role("textbox",name="Search all records",exact=True).fill(saved_name)
            activate(palette.locator(".command-result").filter(has_text=saved_name))
            expect(panel).to_be_visible()
            check_filter([filter_due])
            expect(saved.get_by_text("Saved on this browser only. Record data is not copied.",exact=True)).to_be_visible()
            # New browser context must not inherit local storage.
            separate=browser.new_page(viewport={"width":1000,"height":800})
            try:
                separate.goto(url+"/lifeos#tasks")
                expect(separate.locator(".filters-page")).to_be_visible()
                expect(separate.get_by_role("button",name=saved_name,exact=True)).to_have_count(0)
            finally:
                separate.close()
            activate(saved.get_by_role("button",name="Unpin "+saved_name,exact=True))
            expect(saved.get_by_role("button",name="Pin "+saved_name,exact=True)).to_be_visible()
            if not touch:
                expect(primary.get_by_role("button",name="Open filter "+saved_name,exact=True)).to_have_count(0)
            activate(saved.get_by_role("button",name="Remove filter "+saved_name,exact=True))
            expect(saved.get_by_role("button",name=saved_name,exact=True)).to_have_count(0)
            page.reload()
            expect(saved.get_by_role("button",name=saved_name,exact=True)).to_have_count(0)
            print("PASS UX24 FILTER-005/006/007/010 saved CRUD, navigation and browser-local storage "+device)

            activate(clear_criteria)
            text_field.fill(prefix+" criteria")
            status_field.select_option("cancelled")
            check_filter([cancelled])
            expect(task_row(cancelled).get_by_role("button",name="Complete "+cancelled["title"],exact=True)).to_be_disabled()
            activate(task_row(cancelled).get_by_role("button",name=cancelled["title"],exact=True))
            status_panel=option("Status")
            status_panel.get_by_role("combobox", name="Status", exact=True).fill("todo")
            save_property(status_panel)
            close_detail()
            expect(panel.get_by_text("No matching tasks.",exact=True)).to_be_visible()
            status_field.select_option("")
            check_filter([filter_due,filter_planned,filter_late,filter_none,cancelled])
            assert core_call("get",{"id":cancelled["id"]})["record"]["data"]["status"]=="todo"
            text_field.fill(prefix+" no such task")
            expect(panel.get_by_text("No matching tasks.",exact=True)).to_be_visible()
            # A newly created task outside current criteria must be discoverable
            # when those criteria are cleared.
            expect(panel.get_by_text("New tasks use normal creation defaults",exact=False)).to_be_visible()
            local=list_add_task(panel)
            if touch:
                expect(local).to_have_count(0)
            activate(page.get_by_role("button",name="Quick add task",exact=True) if touch else local)
            quick=page.get_by_role("dialog",name="Create task",exact=True) if touch else panel.get_by_role("form",name="Quick add task",exact=True)
            plain_name=prefix+" plain title"
            quick.get_by_role("textbox",name="Task name",exact=True).fill(plain_name)
            activate(quick.get_by_role("button",name="Add task",exact=True))
            expect(quick).to_have_count(0)
            expect(panel.get_by_role("button",name=plain_name,exact=True)).to_have_count(0)
            activate(clear_criteria)
            expect(panel.get_by_role("button",name=plain_name,exact=True)).to_be_visible()
            plain=next(row for row in core_call("list",{"kind":"Task","query":plain_name,"full":True,"limit":50})["items"] if row["title"]==plain_name)
            linked_records.append(plain)
            assert not plain["project_id"] and not plain["area_id"]
            assert plain["data"]["status"]=="todo" and not plain["data"].get("due_date") and not plain["data"].get("scheduled_at") and not plain["data"].get("labels")
            print("PASS UX24 TASK-024/025/028 cancelled recovery and filtered creation "+device)

            # Keep unavailable saved references exact. An archived project and
            # removed label must not cause the filter to match unrelated tasks.
            missing_project=core_call("create",{"kind":"Project","title":prefix+" missing filter project",
                "mutation_key":"ux24_missing_filter_project_"+device})["record"]
            linked_records.append(missing_project)
            missing_tag="ux24-"+device+"-missing"
            missing_task=fixture_task("missing filter task",{"labels":missing_tag},project_id=missing_project["id"])
            page.reload()
            expect(project_field.locator("option[value='"+missing_project["id"]+"']")).to_have_count(1)
            project_field.select_option(missing_project["id"])
            label_field.select_option(missing_tag)
            missing_name=prefix+" missing references"
            activate(panel.get_by_role("button",name="Save current filter",exact=True))
            saved.get_by_label("Filter name",exact=True).fill(missing_name)
            activate(saved.get_by_role("button",name="Save filter",exact=True))
            expect(saved.get_by_role("button",name=missing_name,exact=True)).to_be_visible()
            assert core_call("update",{"id":missing_task["id"],"expected_revision":missing_task["revision"],
                "mutation_key":"ux24_remove_filter_label_"+device,"data":{"labels":None}})["status"]=="ok"
            assert core_call("archive",{"id":missing_project["id"],"expected_revision":missing_project["revision"],
                "mutation_key":"ux24_archive_filter_project_"+device})["status"]=="ok"
            page.reload()
            activate(saved.get_by_role("button",name=missing_name,exact=True))
            expect(project_field).to_have_value(missing_project["id"])
            expect(label_field).to_have_value(missing_tag)
            expect(panel.get_by_text("A selected label or project is not in the loaded catalog.",exact=False)).to_be_visible()
            expect(panel.get_by_text("No matching tasks.",exact=True)).to_be_visible()
            activate(saved.get_by_role("button",name="Remove filter "+missing_name,exact=True))
            activate(clear_criteria)
            print("PASS UX24 FILTER-008/009 missing references and truthful empty results "+device)

            # Week archive uses the ordinary planner menu and original scope.
            week_task=fixture_task("week lifecycle",{"scheduled_at":today+"T12:00:00.000Z"})
            visit("week",".week-view")
            page.reload()
            expect(page.locator(".week-view")).to_be_visible()
            if touch:
                activate(week_jump(page, today))
            week_card=page.locator('.week-view-task[data-task-id="'+week_task["id"]+'"]')
            if touch:
                expect(week_card.get_by_role("button",name="Move "+week_task["title"],exact=True)).not_to_be_visible()
                activate(week_card.get_by_role("button",name=week_task["title"],exact=True))
                activate(edit_form.get_by_role("button",name="Task actions",exact=True))
                activate(edit_form.get_by_role("button",name="Archive task",exact=True))
            else:
                activate(week_card.get_by_role("button",name="Move "+week_task["title"],exact=True))
                activate(page.get_by_role("dialog",name="Move "+week_task["title"],exact=True).get_by_role("button",name="Archive task",exact=True))
            expect(page.get_by_text("Task archived",exact=True)).to_be_visible()
            visit("archive",".archive-page")
            activate(page.get_by_role("button",name="Restore "+week_task["title"],exact=True))
            expect(page.get_by_text("Task restored",exact=True)).to_be_visible()
            restored_week=core_call("get",{"id":week_task["id"]})["record"]
            assert restored_week["project_id"]==week_task["project_id"] and restored_week["data"]==week_task["data"]
            visit("week",".week-view")
            expect(page.locator('.week-view-task[data-task-id="'+week_task["id"]+'"]')).to_be_visible()
            print("PASS UX24 TASK-019/020 planner archive and scoped restore "+device)

            # Conflict-safe Undo must not overwrite edits from a second client.
            undo_root=fixture_task("undo root",{"status":"doing"})
            undo_child=fixture_task("undo child",{"parent_id":undo_root["id"]})
            visit("project:"+order_project["id"],".project-view")
            page.reload()
            expect(task_row(undo_root)).to_be_visible()
            activate(task_row(undo_root).get_by_role("button",name="Complete "+undo_root["title"],exact=True))
            expect(page.get_by_text("Task completed",exact=True)).to_be_visible()
            completed_root=core_call("get",{"id":undo_root["id"]})["record"]
            completed_child=core_call("get",{"id":undo_child["id"]})["record"]
            assert completed_root["data"]["status"]=="done" and completed_child["data"]["status"]=="done"
            edited_child=core_call("update",{"id":completed_child["id"],"expected_revision":completed_child["revision"],
                "mutation_key":"ux24_undo_conflict_"+device,"title":completed_child["title"]+" changed"})["record"]
            error_count=len(errors)
            activate(page.get_by_role("button",name="Undo",exact=True))
            expect(page.get_by_text("Could not undo completion (REVISION_CONFLICT).",exact=True)).to_be_visible()
            assert core_call("get",{"id":undo_root["id"]})["record"]==completed_root
            assert core_call("get",{"id":undo_child["id"]})["record"]==edited_child
            expected_errors=errors[error_count:]
            assert all("409" in error for error in expected_errors),expected_errors
            del errors[error_count:]
            visit("completed",".completed-group")
            activate(task_row(undo_root).get_by_role("button",name="Reopen "+undo_root["title"],exact=True))
            expect(page.get_by_text("Task reopened",exact=True)).to_be_visible()
            visit("project:"+order_project["id"],".project-view")
            expect(task_row(undo_root)).to_be_visible()
            assert core_call("get",{"id":undo_root["id"]})["record"]["data"]["status"]=="todo"
            assert core_call("get",{"id":undo_child["id"]})["record"]==edited_child
            row_action(undo_root,"Archive task")
            expect(page.get_by_text("Task archived",exact=True)).to_be_visible()
            archived_root=core_call("get",{"id":undo_root["id"]})["record"]
            remote_restored=core_call("restore",{"id":undo_root["id"],"expected_revision":archived_root["revision"],
                "mutation_key":"ux24_remote_restore_"+device})["record"]
            remote_archived=core_call("archive",{"id":undo_root["id"],"expected_revision":remote_restored["revision"],
                "mutation_key":"ux24_remote_archive_"+device})["record"]
            error_count=len(errors)
            activate(page.get_by_role("button",name="Undo",exact=True))
            expect(page.get_by_text("Could not undo completion (REVISION_CONFLICT).",exact=True)).to_be_visible()
            assert core_call("get",{"id":undo_root["id"]})["record"]==remote_archived
            expected_errors=errors[error_count:]
            assert all("409" in error for error in expected_errors),expected_errors
            del errors[error_count:]
            print("PASS UX24 TASK-018/021/022 independent reopen and conflict-safe undo "+device)

            # The existing project/subject/dashboard create cases above are
            # complemented by actual task creation from each remaining surface.
            for route,selector,source,kind,expected_area,planned in (
                ("inbox",".inbox-unified","inbox","inline",None,False),
                ("today",".today-page","today","inline",None,True),
                ("week",".week-view","week","inline",None,True),
                ("calendar",".calendar-view","calendar","dialog",None,True),
                ("area:"+linked_area["id"],".area-detail","area","inline",linked_area["id"],False),
            ):
                visit(route,selector)
                if source=="today":
                    if touch:
                        opener=page.get_by_role("button",name="Quick add task",exact=True)
                        expect(page.locator(".today-page").get_by_role("button",name="Add task",exact=True)).to_have_count(0)
                    else:
                        opener=page.locator(".today-page").get_by_role("button",name="Add task",exact=True)
                elif source=="week":
                    if touch:
                        activate(week_jump(page, today))
                    opener=page.locator("#week-day-"+today).get_by_role("button",name="Add task on "+today,exact=True)
                elif source=="calendar":
                    opener=page.locator(".calendar-agenda-actions").get_by_role("button",name="Task",exact=True)
                else:
                    surface=page.locator(".area-task-list" if source=="area" else selector)
                    local=list_add_task(surface)
                    if touch:
                        expect(local).to_have_count(0)
                    opener=page.get_by_role("button",name="Quick add task",exact=True) if touch else local
                activate(opener)
                creation=page.get_by_role("form",name="Quick add task",exact=True) if kind=="inline" and not touch else page.get_by_role("dialog",name="Create task",exact=True)
                # Route names are fixture identifiers, not natural-language dates.
                name=prefix+" create from "+("daily overview" if source=="today" else source)
                creation.get_by_role("textbox",name="Task name",exact=True).fill(name)
                with page.expect_response(lambda response: response.url.endswith("/api/lifeos/v1/create") and response.request.post_data_json.get("title")==name) as created_response:
                    activate(creation.get_by_role("button",name="Add task",exact=True))
                expect(creation).to_have_count(0)
                receipt=created_response.value.json()
                assert receipt["status"]=="ok",receipt
                created=core_call("get",{"id":receipt["record"]["id"]})["record"]
                linked_records.append(created)
                assert created.get("area_id")==expected_area and not created.get("project_id"),created
                assert not created["data"].get("due_date")
                if planned:
                    assert created["data"]["scheduled_at"][:10]==today and created["data"].get("scheduled_has_time") is not True
                else:
                    assert not created["data"].get("scheduled_at")
                page.reload()
                if source=="calendar":
                    activate(page.get_by_role("button",name="Scheduled",exact=True))
                    expect(page.locator(".calendar-agenda").get_by_title("Scheduled: "+name,exact=True)).to_be_visible()
                else:
                    if source=="week" and touch:
                        activate(week_jump(page, today))
                    expect(page.locator(selector).get_by_role("button",name=name,exact=True)).to_be_visible()
                assert core_call("get",{"id":created["id"]})["record"]==created
            print("PASS UX24 TASK-001 inbox/today/week/calendar/area and earlier project/subject/dashboard creation "+device)

            # Open and edit one exact identity from all seven task displays.
            matrix_project=core_call("create",{"kind":"Project","title":prefix+" route matrix project",
                "mutation_key":"ux24_matrix_project_"+device})["record"]
            linked_records.append(matrix_project)
            matrix_task=core_call("create",{"kind":"Task","title":prefix+" route matrix task",
                "project_id":matrix_project["id"],"area_id":subject_table["area_id"],
                "mutation_key":"ux24_matrix_task_"+device,
                "data":{"subject_id":subject["id"],"scheduled_at":today+"T12:00:00.000Z"}})["record"]
            linked_records.append(matrix_task)
            matrix_page=core_call("create",{"kind":"WorkspacePage","title":prefix+" route matrix dashboard",
                "mutation_key":"ux24_matrix_page_"+device,
                "data":{"layout":[{"key":"tasks","type":"table","title":"Task source",
                    "source":{"kind":"Task","project_id":matrix_project["id"]},"columns":[{"field":"title","label":"Task"}]}]}})["record"]
            linked_records.append(matrix_page)
            current=matrix_task
            for route,selector,source in (
                ("project:"+matrix_project["id"],".project-view","list"),
                ("today",".today-page","today"),
                ("week",".week-view","week"),
                ("calendar",".calendar-view","calendar"),
                ("subject:"+subject["id"],".subject-view","subject"),
                ("search",".workspace-search","search"),
                ("page:"+matrix_page["id"],".dashboard-page","dashboard"),
            ):
                visit(route,selector)
                surface=page.locator(selector)
                title=current["title"]
                if source=="week" and touch:
                    activate(week_jump(page, today))
                if source=="calendar":
                    activate(surface.get_by_role("button",name="Scheduled",exact=True))
                    target=surface.locator(".calendar-agenda").get_by_title("Scheduled: "+title,exact=True)
                elif source=="search":
                    surface.get_by_role("textbox",name="Search all records",exact=True).fill(title)
                    target=surface.locator(".workspace-search-result").filter(has_text=title)
                elif source=="dashboard":
                    target=surface.get_by_role("button",name="Open "+title,exact=True)
                else:
                    target=surface.get_by_role("button",name=title,exact=True)
                activate(target)
                name=title+" "+source
                name_form = name_editor()
                expect(name_form.get_by_role("textbox",name="Task name",exact=True)).to_have_value(title)
                name_form.get_by_role("textbox",name="Task name",exact=True).fill(name)
                save_property(name_form, title=True)
                close_detail()
                saved_task=core_call("get",{"id":matrix_task["id"]})["record"]
                assert saved_task["title"]==name and saved_task["revision"]>current["revision"]
                assert saved_task["project_id"]==current["project_id"] and saved_task["area_id"]==current["area_id"]
                for field in ("scheduled_at","subject_id","due_date","parent_id","section_id","description","labels","repeat"):
                    assert saved_task["data"].get(field)==current["data"].get(field),(source,field,saved_task,current)
                assert bool(saved_task["data"].get("scheduled_has_time"))==bool(current["data"].get("scheduled_has_time"))
                assert saved_task["data"].get("status","todo")==current["data"].get("status","todo")
                assert saved_task["data"].get("priority","normal")==current["data"].get("priority","normal")
                current=saved_task
            print("PASS UX24 TASK-016 edit same task identity from seven displays "+device)

            # Optimistic feedback must precede the response on touch as well.
            visit("project:"+matrix_project["id"],".project-view")
            held=[]
            def hold_matrix_completion(route):
                held.append(route)
            page.route("**/api/lifeos/v1/complete_tree",hold_matrix_completion)
            with page.expect_request("**/api/lifeos/v1/complete_tree"):
                activate(task_row(current).get_by_role("button",name="Complete "+current["title"],exact=True))
            expect(task_row(current)).to_have_count(0,timeout=2000)
            expect(page.get_by_text("Task completed",exact=True)).to_have_count(0)
            assert len(held)==1
            held[0].continue_()
            expect(page.get_by_text("Task completed",exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/complete_tree",hold_matrix_completion)
            assert core_call("get",{"id":current["id"]})["record"]["data"]["status"]=="done"
            activate(page.get_by_role("button",name="Undo",exact=True))
            expect(task_row(current)).to_be_visible()
            print("PASS UX24 TASK-017 immediate exit before confirmed response and successful Undo "+device)
            row_action(current,"Archive task")
            expect(page.get_by_text("Task archived",exact=True)).to_be_visible()
            activate(page.get_by_role("button",name="Undo",exact=True))
            expect(task_row(current)).to_be_visible()
            activate(task_row(current).get_by_role("button",name=current["title"],exact=True))
            activate(edit_form.get_by_role("button", name="Task actions", exact=True))
            activate(edit_form.get_by_role("button",name="Archive task",exact=True))
            expect(edit_form).to_have_count(0)
            expect(page.get_by_text("Task archived",exact=True)).to_be_visible()
            visit("archive",".archive-page")
            activate(page.get_by_role("button",name="Restore "+current["title"],exact=True))
            expect(page.get_by_text("Task restored",exact=True)).to_be_visible()
            restored=core_call("get",{"id":current["id"]})["record"]
            assert restored["project_id"]==current["project_id"] and restored["area_id"]==current["area_id"] and restored["data"]["subject_id"]==current["data"]["subject_id"]
            visit("project:"+matrix_project["id"],".project-view")
            expect(task_row(current)).to_be_visible()
            print("PASS UX24 TASK-019/020/021/022 row and inspector archive, restore and ordinary undo "+device)

            # Import-only malformed references are simulated at the read
            # boundary; Core integration separately exercises their repair.
            cycle_a=fixture_task("import cycle a",project_id=matrix_project["id"])
            cycle_b=fixture_task("import cycle b",project_id=matrix_project["id"])
            missing=fixture_task("import missing section",project_id=matrix_project["id"])
            def imported_links(route):
                args=route.request.post_data_json
                if args.get("kind")!="Task" or args.get("project_id")!=matrix_project["id"]:
                    route.continue_()
                    return
                response=route.fetch()
                payload=response.json()
                for item in payload.get("items",[]):
                    if item["id"]==cycle_a["id"]:
                        item["data"]["parent_id"]=cycle_b["id"]
                    elif item["id"]==cycle_b["id"]:
                        item["data"]["parent_id"]=cycle_a["id"]
                    elif item["id"]==missing["id"]:
                        item["data"]["section_id"]="los_"+"f"*32
                route.fulfill(response=response,json=payload)
            page.route("**/api/lifeos/v1/list",imported_links)
            page.reload()
            expect(page.get_by_text("Some parent links form a cycle.",exact=False)).to_be_visible()
            for item in (cycle_a,cycle_b,missing):
                expect(task_row(item)).to_be_visible()
            page.unroute("**/api/lifeos/v1/list",imported_links)
            page.reload()
            expect(page.get_by_text("Some parent links form a cycle.",exact=False)).to_have_count(0)
            print("PASS UX24 SUB-012/SEC-018 imported-link fallback visibility (simulated read) "+device)

            # Include the sixth page so filtering and ordering must use all 251 tasks.
            # Keep the two scopes
            # separate: a cold project now also warms the GLOBAL Task source.
            # Feeding that unrelated read synthetic cursors and unroute()ing
            # on project readiness can leak a fake cursor into the real API.
            partial_project=None
            partial_offsets=[]
            def partial_tasks(route):
                args=route.request.post_data_json
                matching_scope=(args.get("project_id")==partial_project and
                    not any(args.get(key) for key in ("area_id","subject_id","collection_id")))
                if args.get("kind")!="Task" or not args.get("full") or not matching_scope:
                    route.continue_()
                    return
                offset=int(args["cursor"].split("_")[-1]) if args.get("cursor") else 0
                partial_offsets.append(offset)
                rows=[]
                for index in range(offset,min(offset+50,251)):
                    record=dict(filter_due)
                    record.update({"id":"los_"+format(50000+index,"032x"),"title":"Partial fixture "+str(index),
                        "project_id":order_project["id"],"area_id":None,"data":{"status":"todo"}})
                    rows.append(record)
                route.fulfill(status=200,json={"status":"ok","items":rows,"next_cursor":"partial_"+str(offset+50) if offset<250 else None})

            # Navigate first, then start a fresh document under the scoped
            # interception. The assertion checks the last real row.
            visit("tasks",".filters-page")
            page.route("**/api/lifeos/v1/list",partial_tasks)
            page.reload()
            activate(clear_criteria)
            text_field.fill("Partial fixture 250")
            expect(panel.get_by_text("Partial fixture 250",exact=True)).to_be_visible()
            assert partial_offsets==[0,50,100,150,200,250],partial_offsets
            expect(panel.get_by_text("Only the first 250",exact=False)).to_have_count(0)
            text_field.fill("Not present in the complete records")
            expect(panel.get_by_text("No matching tasks.",exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/list",partial_tasks)

            visit("project:"+order_project["id"],".project-view")
            partial_project=order_project["id"]
            partial_offsets.clear()
            page.route("**/api/lifeos/v1/list",partial_tasks)
            page.reload()
            expect(page.locator(".project-view").get_by_text("Partial fixture 250",exact=True)).to_be_visible()
            assert partial_offsets==[0,50,100,150,200,250],partial_offsets
            expect(page.get_by_text("Ordering is unavailable with partial data.",exact=True)).to_have_count(0)
            expect(page.locator(".project-view .task-row")).to_have_count(251)
            # All rows are leaves. Do not mount a hidden button and icon per task.
            expect(page.locator(".project-view .task-tree-toggle")).to_have_count(0)
            page.unroute("**/api/lifeos/v1/list",partial_tasks)
            page.reload()
            expect(section_lane(rank_a)).to_be_visible()
            print("PASS UX24 FILTER-009/SEC-015 complete pagination for filters and project tasks "+device)



            for record in reversed(linked_records):
                current = core_call("get", {"id":record["id"]})["record"]
                if not current["archived_at"]:
                    assert core_call("archive", {"id":current["id"],"expected_revision":current["revision"],"mutation_key":"ux24_cleanup_" + current["id"]})["status"] == "ok"

            for record in [task, *fixtures, saved_section, project_record]:
                current = core_call("get", {"id": record["id"]})["record"]
                assert core_call("archive", {"id":current["id"],"expected_revision":current["revision"],"mutation_key":"ux24_cleanup_" + current["id"]})["status"] == "ok"
            if touch:
                page.close()
                page = desktop_page
        assert not errors, errors
        print("PASS: active React UI, task create/complete/undo, week scheduling, calendar, adaptive areas, visual builder, stale revision, collection escaping, mobile layout, reduced motion, UX24 touch creation and sections")
    except Exception:
        page.screenshot(path=str(output / "failure.png"))
        raise
    finally:
        browser.close()
