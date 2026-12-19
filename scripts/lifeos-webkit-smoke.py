"""Focused touch acceptance on Playwright WebKit (not physical iOS)."""
import os
import sys
from importlib.metadata import version
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from notes_document_acceptance import verify_document_editor, verify_journal_document, note_entry, choose_document_mode, expect_document_mode, back_to_notes

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.webkit.launch(headless=True)
    print("WEBKIT browser version:", browser.version, "Playwright:", version("playwright"), flush=True)
    context = browser.new_context(**playwright.devices["iPhone 13"])
    page = context.new_page()
    errors = []
    csp_violations = []
    unsupported_viewport = 'Viewport argument key "interactive-widget" not recognized and ignored.'
    def on_console(message):
        if message.text.startswith("LIFEOS_CSP_DIAGNOSTIC "):
            csp_violations.append(message.text)
            print(message.text, flush=True)
        elif message.type == "error" and message.text != unsupported_viewport:
            errors.append({"message":message.text,"location":message.location})
        elif message.text == unsupported_viewport:
            # Chromium uses this directive; WebKit ignores it. The resize
            # assertions still run and no actual CSP diagnostic is suppressed.
            print("WEBKIT unsupported interactive-widget viewport directive", flush=True)

    context.add_init_script("""() => {
        document.addEventListener('securitypolicyviolation', event => {
            console.warn('LIFEOS_CSP_DIAGNOSTIC ' + JSON.stringify({
                directive:event.effectiveDirective, blocked:event.blockedURI,
                source:event.sourceFile, line:event.lineNumber,
                column:event.columnNumber, sample:event.sample
            }));
        });
    }""")

    def observe(page):
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", on_console)
        page.on("crash", lambda _: print("WEBKIT content process crashed", flush=True))

    observe(page)

    def assert_clean_application(phase):
        # Drain queued violation events before checking the cumulative observers.
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert not csp_violations, (phase, csp_violations)
        assert not errors, (phase, errors)

    def core(operation, args):
        result = page.evaluate("""async ({operation, args}) => {
            const response = await fetch('/api/lifeos/v1/' + operation, {
                method: 'POST', credentials: 'same-origin',
                headers: {'Content-Type': 'application/json', 'X-LifeOS-Client': '1'},
                body: JSON.stringify(args)
            });
            return response.json();
        }""", {"operation": operation, "args": args})
        assert result["status"] == "ok", result
        return result

    def find(kind, title):
        return next(item for item in core("list", {"kind":kind,"full":True,"limit":50})["items"] if item["title"] == title)

    def check_width():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

    try:
        response = page.goto(url + "/lifeos#inbox")
        assert response is not None
        csp = response.headers["content-security-policy"]
        assert "style-src 'self'" in csp and "'unsafe-inline'" not in csp
        expect(page.locator(".inbox-unified")).to_be_visible()
        nav = page.locator(".mobile-nav")
        add = page.locator(".header").get_by_role("combobox", name="Inbox options", exact=True)
        expect(add).to_be_visible()
        expect(add.locator("option").filter(has_text="Task drafts")).to_have_count(1)
        expect(add.locator("option").filter(has_text="Add record")).to_have_count(1)

        # The native plus and Browse must have independent touch targets.
        browse_trigger = nav.get_by_role("button", name="Browse", exact=True)
        browse = page.locator(".browse-page")
        native_add = page.locator(".header").locator(".native-action-menu select")
        for width in (320, 390, 430):
            page.set_viewport_size({"width":width,"height":844})
            assert nav.evaluate("""el => {
                const b=[...el.querySelectorAll('button')].find(b=>b.textContent.trim()==='Browse').getBoundingClientRect();
                const a=document.querySelector('.header .native-action-menu select').getBoundingClientRect();
                return a.bottom<=b.top && a.width>=44 &&
                    [...el.querySelectorAll('button')].find(b=>b.textContent.trim()==='Browse').contains(
                        document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)) &&
                    document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)===
                        document.querySelector('.header .native-action-menu select');
            }""")
            # Exercise the case where the previously used native command
            # control retained focus before the user tapped Browse.
            native_add.focus()
            browse_trigger.tap()
            expect(browse).to_be_visible()
            expect(browse_trigger).to_have_attribute("aria-current","page")
            assert page.url.endswith("#browse")
            expect(native_add).to_be_enabled()
            expect(browse.locator("select")).to_have_count(0)
            expect(page.get_by_role("dialog",name="Add record",exact=True)).to_have_count(0)
            expect(page.locator(".mobile-task-composer")).to_have_count(0)
            assert page.evaluate("!document.querySelector('.app-shell > main').inert")
            nav.get_by_role("button",name="Inbox",exact=True).tap()
            expect(page.locator(".inbox-unified")).to_be_visible()
            expect(browse).to_have_count(0)
            expect(native_add).to_be_enabled()
            check_width()
        page.set_viewport_size({"width":390,"height":844})
        browse_trigger.tap()
        expect(browse).to_be_visible()
        page.reload()
        expect(browse).to_be_visible()
        expect(native_add).to_be_enabled()
        from browse_cards_acceptance import assert_browse_cards, assert_browse_creation, assert_browse_persistence
        assert_browse_cards(page)
        assert_browse_creation(page)
        assert_browse_persistence(page)
        # Do not take a screenshot on the application under acceptance.
        # Playwright's screenshot preparation can inject inline styles and
        # contaminate subsequent console diagnostics across navigations.
        assert_clean_application("Browse layout, creation, persistence and reload")
        print("PASS WEBKIT Browse card layout and isolated native create touch targets",flush=True)

        native_add.select_option(label="Add record")
        page.get_by_role("dialog",name="Add record").get_by_text("Project",exact=True).tap()
        editor = page.get_by_role("dialog", name="Create projects", exact=True)
        expect(editor.get_by_label("Title", exact=True)).to_be_focused()
        editor.get_by_label("Title", exact=True).fill("WebKit mobile project")
        editor.get_by_role("button", name="Create", exact=True).tap()
        expect(editor).to_have_count(0)
        expect(native_add).to_be_enabled()
        project = find("Project", "WebKit mobile project")
        nav.get_by_role("button", name="Browse", exact=True).tap()
        browse = page.locator(".browse-page")
        expect(browse.get_by_role("button",name="Projects",exact=True)).to_have_attribute("aria-expanded","true")
        browse.get_by_role("button", name=project["title"], exact=True).tap()
        expect(page.locator(".project-view")).to_be_visible()
        expect(browse).to_have_count(0)
        print("PASS WEBKIT CREATE-004/NAV-004 global create and discovery")

        expect(page.locator(".add-section-inline")).to_have_count(0)
        page.locator(".header").get_by_role("combobox",name="Project options",exact=True).select_option(label="Add section")
        form = page.get_by_role("form", name="Create section", exact=True)
        form.get_by_label("Section name", exact=True).fill("WebKit section")
        form.get_by_role("button", name="Save", exact=True).tap()
        expect(form).to_have_count(0)
        section = find("Section", "WebKit section")
        assert section["data"]["scope_id"] == project["id"]
        lane = page.locator('.task-section[data-section-key="' + section["id"] + '"]')
        lane.get_by_role("button", name="Add task", exact=True).tap()
        composer = page.get_by_role("dialog", name="Create task", exact=True)
        composer.get_by_role("textbox", name="Task name", exact=True).fill("WebKit linked task")
        composer.get_by_role("button", name="Add task", exact=True).tap()
        expect(composer).to_have_count(0)
        task = find("Task", "WebKit linked task")
        assert task["project_id"] == project["id"] and task["data"]["section_id"] == section["id"]

        trigger = lane.get_by_role("combobox", name="Actions for section WebKit section", exact=True)
        expect(trigger).to_be_visible()
        assert trigger.evaluate("""el => {
            const r=el.getBoundingClientRect(), v=visualViewport;
            return r.left>=v.offsetLeft && r.top>=v.offsetTop &&
                r.right<=v.offsetLeft+v.width+1 && r.bottom<=v.offsetTop+v.height+1 &&
                document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
        }""")
        expect(trigger.locator("option").filter(has_text="Move up")).to_be_disabled()
        trigger.select_option(label="Rename section")
        rename = page.get_by_role("dialog", name="Rename section", exact=True)
        expect(rename.get_by_label("Section name", exact=True)).to_have_value("WebKit section")
        rename.get_by_label("Section name", exact=True).fill("WebKit renamed section")
        rename.get_by_role("button", name="Save", exact=True).tap()
        expect(rename).to_have_count(0)
        persisted = core("get", {"id":section["id"]})["record"]
        assert persisted["title"] == "WebKit renamed section"
        assert core("get", {"id":task["id"]})["record"] == task
        # A committed navigation plus the persisted-record assertions below
        # is the actual acceptance boundary, not the unrelated load event.
        page.reload(wait_until="domcontentloaded")
        expect(lane.get_by_text("WebKit renamed section", exact=True)).to_be_visible()
        expect(lane.get_by_text(task["title"], exact=True)).to_be_visible()
        check_width()
        assert_clean_application("Project creation, section rename and reload")
        task_actions = lane.get_by_role("combobox", name="Actions for "+task["title"], exact=True)
        expect(task_actions).to_have_count(0)
        lane.get_by_role("button", name=task["title"], exact=True).tap()
        expect(page.locator(".mobile-task-view")).to_be_visible()
        inspector = page.get_by_role("combobox", name="Task actions", exact=True)
        expect(inspector).to_be_visible()
        expect(inspector.locator("option").filter(has_text="Archive task")).to_be_enabled()
        inspector.select_option(label="Edit task name")
        title_field = page.locator('.mobile-task-field[data-mobile-field="title"]')
        expect(title_field.get_by_role("textbox", name="Task name", exact=True)).to_have_value(task["title"])
        page.keyboard.press("Escape")
        expect(title_field).to_have_count(0)
        expect(inspector).to_have_value("")
        page.get_by_role("button", name="Close task", exact=True).tap()
        expect(page.locator(".mobile-task-view")).to_have_count(0)
        assert core("get", {"id":task["id"]})["record"] == task
        # The native inspector must preserve the original section move semantics,
        # not merely expose the generic Section property editor.
        destination = core("create", {
            "kind":"Section","title":"WebKit destination section",
            "mutation_key":"webkit_context_destination",
            "data":{"scope_type":"project","scope_id":project["id"],"position":2000}
        })["record"]
        child = core("create", {
            "kind":"Task","title":"WebKit linked child","project_id":project["id"],
            "mutation_key":"webkit_context_child",
            "data":{"parent_id":task["id"],"section_id":section["id"]}
        })["record"]
        # The previous reload already proved same-page persistence. Open an
        # independent document to verify newly added records and context actions.
        # Keep the error/CSP observers on both documents; do not ignore timeouts.
        previous = page
        page = context.new_page()
        observe(page)
        page.goto(url + "/lifeos#project:" + project["id"], wait_until="domcontentloaded")
        expect(page.locator(".project-view")).to_be_visible()
        lane = page.locator('.task-section[data-section-key="' + section["id"] + '"]')
        expect(lane.get_by_role("button",name=child["title"],exact=True)).to_be_visible()
        expect(page.locator('.task-section[data-section-key="' + destination["id"] + '"]')).to_be_visible()
        previous.close()
        nav = page.locator(".mobile-nav")
        native_add = page.locator(".header .native-action-menu select")
        inspector = page.get_by_role("combobox", name="Task actions", exact=True)
        lane.get_by_role("button",name=task["title"],exact=True).tap()
        expect(inspector.locator("option").filter(has_text="Move to WebKit destination section")).to_be_enabled()
        inspector.select_option(label="Move to WebKit destination section")
        expect(inspector).to_have_count(0)
        expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
        for moved in (task,child):
            assert core("get", {"id":moved["id"]})["record"]["data"]["section_id"]==destination["id"]
        moved_lane=page.locator('.task-section[data-section-key="'+destination["id"]+'"]')
        moved_lane.get_by_role("button",name=task["title"],exact=True).tap()
        inspector.select_option(label="Move to WebKit renamed section")
        expect(inspector).to_have_count(0)
        expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
        for moved in (task,child):
            assert core("get", {"id":moved["id"]})["record"]["data"]["section_id"]==section["id"]
        print("PASS WEBKIT native inspector section commands preserve the entire task tree")

        page.goto(url + "/lifeos#week")
        expect(page.locator(".week-view")).to_be_visible()
        expect(page.get_by_role("group", name="Week layout")).to_have_count(0)
        expect(page.locator(".week-view-day:visible")).to_have_count(7)
        from week_agenda_acceptance import assert_week_agenda
        assert_week_agenda(page)
        week_header=page.locator(".header")
        week_range=week_header.locator("[data-week-range]")
        current=week_range.inner_text()
        week_header.get_by_role("button",name="Next week",exact=True).tap()
        expect(week_range).not_to_have_text(current)
        return_week=week_header.get_by_role("button",name=week_range.inner_text(),exact=True)
        expect(return_week).to_have_accessible_description("Return to this week")
        return_week.tap()
        expect(week_range).to_have_text(current)
        from week_swipe_acceptance import assert_week_swipe
        assert_week_swipe(page)
        week_card=page.locator('.week-view-task[data-task-id="'+task["id"]+'"]')
        pool_trigger=page.locator(".header").get_by_role("combobox",name="Page options",exact=True)
        if week_card.count()==0:
            pool_trigger.select_option(label="Unscheduled")
        expect(week_card.locator(".week-task-menu")).to_have_count(0)
        week_card.get_by_role("button",name=task["title"],exact=True).tap()
        move_control = page.get_by_role("combobox", name="Task actions", exact=True)
        expect(move_control).to_be_visible()
        dates = move_control.locator('optgroup[label="Schedule in week"] option')
        expect(dates).to_have_count(8)
        target_day = page.locator(".week-view-day time").first.get_attribute("datetime")
        target_value = dates.first.get_attribute("value")
        move_control.select_option(value=target_value)
        target_lane = page.locator("#week-day-" + target_day)
        expect(target_lane.get_by_text(task["title"], exact=True)).to_be_visible()
        expect(page.get_by_text("Scheduled for " + target_day, exact=True)).to_be_visible()
        expect(move_control).to_have_count(0)
        assert core("get", {"id":task["id"]})["record"]["data"]["scheduled_at"].startswith(target_day)
        target_lane.get_by_role("button",name=task["title"],exact=True).tap()
        expect(move_control).to_be_visible()
        move_control.select_option(label="Unscheduled")
        expect(move_control).to_have_count(0)
        expect(page.get_by_text("Removed from the week",exact=True)).to_be_visible()
        assert not core("get", {"id":task["id"]})["record"]["data"].get("scheduled_at")
        before=core("get",{"id":task["id"]})["record"]
        pool_trigger.select_option(label="Unscheduled")
        pool=page.get_by_role("dialog",name="Unscheduled tasks",exact=True)
        expect(pool).to_be_visible()
        expect(pool.get_by_role("button",name="Close unscheduled",exact=True)).to_be_focused()
        expect(pool.get_by_text(task["title"],exact=True)).to_be_visible()
        pool.get_by_label("Search unscheduled tasks").fill(task["title"])
        pool.get_by_label("Select "+task["title"],exact=True).check()
        expect(pool.get_by_text("1 selected",exact=True)).to_be_visible()
        day=pool.locator('[data-schedule-day="'+target_day+'"]')
        expect(pool.locator("[data-schedule-day]")).to_have_count(7)
        day.tap()
        expect(day).to_have_attribute("aria-pressed","true")
        assert core("get",{"id":task["id"]})["record"]==before
        pool.get_by_role("button",name="Close unscheduled",exact=True).tap()
        expect(pool).to_have_count(0)
        expect(pool_trigger).to_be_focused()
        assert core("get",{"id":task["id"]})["record"]==before
        pool_trigger.select_option(label="Unscheduled")
        pool.get_by_label("Search unscheduled tasks").fill(task["title"])
        pool.get_by_label("Select "+task["title"],exact=True).check()
        pool.locator('[data-schedule-day="'+target_day+'"]').tap()
        pool.get_by_role("button",name="Schedule selected",exact=True).tap()
        expect(pool.locator(".week-batch-result")).to_contain_text("1 scheduled · 0 rejected · 0 unconfirmed")
        saved=core("get",{"id":task["id"]})["record"]
        assert saved["data"]["scheduled_at"].startswith(target_day)
        assert saved["data"].get("due_date")==before["data"].get("due_date")
        assert saved["project_id"]==before["project_id"]
        pool.get_by_role("button",name="Close unscheduled",exact=True).tap()
        expect(target_lane.get_by_text(task["title"],exact=True)).to_be_visible()
        print("PASS WEBKIT mobile Unscheduled selection, cancellation and confirmed schedule",flush=True)
        page.goto(url + "/lifeos#project:" + project["id"])
        expect(page.locator(".project-view")).to_be_visible()
        print("PASS WEBKIT native Week schedule and unschedule")

        page.get_by_role("button",name="Quick add task",exact=True).tap()
        editor = page.get_by_role("dialog", name="Create task", exact=True)
        title = editor.get_by_role("textbox", name="Task name", exact=True)
        expect(title).to_be_focused()
        title.fill("WebKit unsaved draft")
        title.dispatch_event("keydown", {"key":"Enter","isComposing":True})
        expect(editor).to_be_visible()
        editor.get_by_role("button", name="Description", exact=True).tap()
        description = editor.get_by_role("textbox", name="Description", exact=True)
        description.fill("WebKit draft details")
        page.set_viewport_size({"width":360,"height":480})
        expect(description).to_have_value("WebKit draft details")
        footer = editor.get_by_role("button", name="Add task", exact=True)
        footer.scroll_into_view_if_needed()
        assert footer.evaluate("el => { const r=el.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight+1; }")
        check_width()
        page.set_viewport_size({"width":390,"height":844})
        editor.get_by_role("button", name="Close quick add", exact=True).tap()
        expect(editor).to_have_count(0)
        expect(native_add).to_be_enabled()
        page.get_by_role("button",name="Quick add task",exact=True).tap()
        expect(title).to_have_value("")
        editor.get_by_role("button",name="Close quick add",exact=True).tap()
        native_add.select_option(label="Task drafts")
        page.get_by_role("dialog",name="Task drafts").get_by_role("button",name="WebKit unsaved draft",exact=True).tap()
        expect(title).to_have_value("WebKit unsaved draft")
        editor.get_by_role("button", name="Close quick add", exact=True).tap()
        expect(editor).to_have_count(0)
        expect(native_add).to_be_enabled()
        assert not any(item["title"] == "WebKit unsaved draft" for item in core("list", {"kind":"Task","full":True,"limit":50})["items"])
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")
        print("PASS WEBKIT SHEET-002/004/005/009/010 emulated resize and draft")
        # Contextual notes use their own scope and the existing safe Markdown
        # reader under the unchanged production CSP.
        project = find("Project", "Synthetic project")
        sample = core("create", {
            "kind":"JournalEntry","title":"WebKit contextual note",
            "project_id":project["id"],"mutation_key":"webkit_scoped_note_acceptance",
            "data":{"date":"2026-12-13","body":"**Private Markdown**","folder":"Work/Ideas","tags":"test"}
        })["record"]
        page.goto(url + "/lifeos#project:" + project["id"])
        expect(page.locator(".project-view")).to_be_visible()
        page.get_by_role("combobox",name="Project options",exact=True).select_option(label="Notes")
        notes = page.locator("[data-notes-workspace]")
        entry = note_entry(notes,sample["id"],sample["title"])
        expect(entry).to_be_visible()
        entry.tap()
        sample = verify_document_editor(page, sample, core)
        expect(notes.locator("article strong")).to_have_text("Private Markdown")
        expect(notes.get_by_role("complementary",name="Documents")).not_to_be_visible()
        for width,height in ((320,440),(390,844),(844,390),(390,844)):
            page.set_viewport_size({"width":width,"height":height})
            expect(notes.locator("article strong")).to_be_visible()
            check_width()
        back_to_notes(page)
        expect(entry).to_be_visible()
        page.goto(url + "/lifeos#journal")
        expect(page.locator(".journal-list")).to_be_visible()
        expect(page.get_by_text(sample["title"],exact=True)).to_have_count(0)
        core("archive", {"id":sample["id"],"expected_revision":sample["revision"],
                         "mutation_key":"webkit_scoped_note_cleanup"})
        print("PASS WEBKIT scoped notes navigation, safe reader and viewport rotation",flush=True)
        verify_journal_document(page, core)
        # No screenshots before this gate: WebKit's Playwright screenshotter
        # can inject temporary inline styles. Keep the application console
        # and CSP gate entirely unfiltered.
        assert_clean_application("Complete WebKit acceptance")
        print("PASS WEBKIT application console and strict CSP (without screenshot instrumentation)", flush=True)

        # Reproduce the screenshot diagnostic on a separate page containing
        # no application code at all, with the exact same response CSP.
        # This is diagnostic only; it cannot change the application gate above.
        control = context.new_page()
        control_errors = []
        control.on("console", lambda message: control_errors.append(message.text) if message.type == "error" else None)
        control_url = url + "/__webkit_screenshot_csp_control"
        control.route(control_url, lambda route: route.fulfill(
            status=200, headers={"content-type":"text/html; charset=utf-8",
                                "content-security-policy":csp},
            body="<!doctype html><title>CSP control</title><p>Screenshot control without app scripts</p>"))
        control.goto(control_url)
        expect(control.get_by_text("Screenshot control without app scripts", exact=True)).to_be_visible()
        assert not control_errors, control_errors
        # First reproduce the exact default screenshot options used by Browse.
        control.screenshot(path=str(output / "webkit-screenshot-csp-control.png"))
        control.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        print("WEBKIT default screenshot-only control diagnostics: " + repr(control_errors), flush=True)
        control_errors.clear()
        control.screenshot(path=str(output / "webkit-screenshot-csp-control-caret.png"), caret="initial")
        control.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        print("WEBKIT caret-initial screenshot-only control diagnostics: " + repr(control_errors), flush=True)
        control.close()
    except Exception:
        # Diagnostic screenshots can themselves produce CSP errors in WebKit;
        # capture only after an acceptance failure has already been established.
        try:
            page.screenshot(path=str(output / "webkit-failure.png"), caret="initial")
        except Exception as diagnostic_error:
            print("Screenshot unavailable: " + str(diagnostic_error), flush=True)
        raise
    finally:
        browser.close()
