"""Focused touch checks against the isolated fixture. The bank feed is synthetic."""

from playwright.sync_api import sync_playwright, expect
import sys

with sync_playwright() as pw:
    browser = pw.webkit.launch()
    page = browser.new_page(**pw.devices["iPhone 13"])
    page.set_default_timeout(12000)

    def visit(view):
        page.goto(sys.argv[1] + "/lifeos#" + view)

    def button(name):
        return page.get_by_role("button", name=name, exact=True).first

    def add_favorite(menu):
        control = page.get_by_label(menu, exact=True).first
        if control.evaluate("e=>e.tagName") == "SELECT":
            option = control.locator("option").filter(has_text="Add to Favorites")
            expect(option).to_be_enabled()
            control.select_option(label="Add to Favorites")
        else:
            control.click()
            page.get_by_text("Add to Favorites", exact=True).click()

    def favorite_response(response):
        return response.url.endswith("/v1/update") and response.request.post_data_json.get(
            "data", {}
        ).get("favorite") is True

    visit("browse")
    nav = page.locator(".mobile-nav")
    expect(nav).to_be_visible()
    search = page.locator(".browse-search")
    compact_search = page.locator(".browse-header .header-search")
    palette = page.get_by_role("dialog", name="Command palette")
    active_search = page.get_by_role("button", name="Search workspace", exact=True)
    expect(active_search).to_have_count(1)
    expect(search).to_be_visible()
    expect(compact_search).to_be_hidden()
    search.tap()
    expect(palette.get_by_role("textbox", name="Search all records")).to_be_focused()
    viewport = page.viewport_size
    page.set_viewport_size({"width": 320, "height": 218})
    expect(palette).to_have_attribute("data-low", "")
    actions = palette.locator(".command-result[data-create]")
    expect(actions).to_have_count(4)
    assert actions.evaluate_all("""buttons => {
        const first=buttons[0].getBoundingClientRect();
        return buttons.every(button => {
            const box=button.getBoundingClientRect();
            const target = document.elementFromPoint(box.x + box.width/2, box.y + box.height/2);
            return Math.abs(first.top - box.top) < 1 && box.width >= 44 && box.height >= 44 &&
                box.bottom <= innerHeight && button.scrollWidth <= button.clientWidth + 1 &&
                button.contains(target);
        });
    }"""), "All four create actions must fit above the keyboard"
    page.set_viewport_size({"width": 320, "height": 568})
    categories = palette.get_by_role("group", name="Search category")
    picker = palette.get_by_role("combobox", name="Search category")
    expect(categories).to_be_visible()
    page.evaluate("document.documentElement.style.fontSize = '200%'")
    expect(categories).to_be_hidden()
    expect(picker).to_be_visible()
    picker.select_option(label="Projects")
    expect(picker).to_have_value("projects")
    page.evaluate("document.documentElement.style.removeProperty('font-size')")
    expect(picker).to_be_hidden()
    projects = categories.get_by_role("button", name="Projects", exact=True)
    expect(projects).to_have_attribute("aria-pressed", "true")
    categories.get_by_role("button", name="All", exact=True).tap()
    print("PASS search category survives switching to double text size and back")
    page.set_viewport_size(viewport)
    button("Close command palette").tap()
    expect(palette).to_have_count(0)
    y = nav.bounding_box()["y"]
    page.wait_for_function("document.documentElement.scrollHeight>innerHeight")
    page.evaluate("window.scrollTo(0,document.documentElement.scrollHeight)")
    page.wait_for_function(
        "window.scrollY>0 && window.scrollY+innerHeight>=document.documentElement.scrollHeight-1"
    )
    assert abs(nav.bounding_box()["y"] - y) < 1
    expect(compact_search).to_be_visible()
    expect(search).to_be_hidden()
    expect(active_search).to_have_count(1)
    assert compact_search.bounding_box()["width"] >= 44
    compact_search.tap()
    expect(palette.get_by_role("textbox", name="Search all records")).to_be_focused()
    page.keyboard.press("Escape")
    expect(palette).to_have_count(0)
    page.evaluate("window.scrollTo(0,0)")
    expect(compact_search).to_be_hidden()
    expect(active_search).to_have_count(1)
    expect(search).to_be_visible()
    print("PASS navbar at bottom and Browse search handoff")
    visit("inbox")
    button("Quick add task").tap()
    sheet = page.get_by_role("dialog", name="Create task")
    sheet.get_by_role("textbox", name="Task name").fill("Test destination")
    sheet.get_by_role("button", name="Project", exact=True).tap()
    expect(sheet.get_by_role("listbox", name="Subject", exact=True)).to_have_count(0)
    sheet.locator(".task-destinations").get_by_text("Reminders").tap()
    sheet.get_by_role("button", name="Close Project options").tap()
    sheet.get_by_role("button", name="Add task", exact=True).tap()
    expect(sheet).to_have_count(0)
    visit("reminders")
    task = page.get_by_text("Test destination", exact=True).first
    task.click()
    button("Move to").click()
    panel = page.locator('[data-mobile-field="project"]')
    panel.get_by_role("listbox", name="Area", exact=True).get_by_text(
        "Study", exact=True
    ).tap()
    subjects = panel.get_by_role("listbox", name="Subject", exact=True)
    expect(subjects).to_contain_text("Synthetic subject")
    panel.locator(".task-destinations").get_by_text("Shopping list").tap()
    expect(subjects).to_have_count(0)
    panel.get_by_role("button", name="Done").tap()
    expect(panel).to_have_count(0)
    button("Close task").tap()
    visit("shopping")
    expect(task).to_be_visible()
    print(
        "PASS first writes from Inbox, study subjects and moving a task between lists"
    )
    visit("journal")
    button("New folder").click()
    page.get_by_label("Folder name", exact=True).fill("Favourite folder")
    button("Apply").click()
    with page.expect_response(favorite_response) as result:
        add_favorite("Folder options: Favourite folder")
    assert result.value.ok and result.value.json()["record"]["data"]["favorite"]
    visit("favorites")
    page.get_by_text("Favourite folder", exact=True).first.click()
    expect(page.locator("[data-folder-open]").first).to_have_attribute(
        "aria-pressed", "true"
    )
    button("New note").click()
    page.get_by_placeholder("Note title").fill("Note A")
    button("Create note").click()
    editor = page.get_by_label("Note Markdown", exact=True).first
    editor.click()
    for prefix, expected in [("1. ", "1."), ("- ", "•")]:
        page.keyboard.press("Control+a")
        page.keyboard.type(prefix + "test")
        marker = editor.locator(".cm-atomic-list-marker")
        expect(marker).to_have_text(expected)
        assert marker.bounding_box()["x"] >= editor.bounding_box()["x"]
        expect(editor.locator(".cm-line")).to_have_count(1)
    print("PASS first line markdown")
    # Open Favorites while the command is still in flight. Its first list is
    # already out of date by the time the write receipt reaches the browser.
    expect(page.locator('[data-save-phase]')).to_have_attribute("data-save-phase", "clean")
    pending, stale = [], []

    def hold_list(route):
        args = route.request.post_data_json
        if not stale and args.get("kind") == "JournalEntry" and args.get("favorites_only"):
            stale.append((route, route.fetch()))
            pending.pop().continue_()
        else:
            route.continue_()

    page.route("**/v1/update", lambda route: pending.append(route), times=1)
    page.route("**/v1/list", hold_list)
    add_favorite("Document options")
    with page.expect_response(favorite_response) as result:
        visit("favorites")
    assert result.value.ok and result.value.json()["record"]["data"]["favorite"]
    assert len(stale) == 1
    route, earlier = stale[0]
    assert earlier.ok and not earlier.json()["items"]
    favorite = page.get_by_text("Note A", exact=True).first
    expect(favorite).to_be_visible()
    route.fulfill(response=earlier)
    page.unroute("**/v1/list", hold_list)
    favorite.click()
    expect(editor).to_be_visible()
    print("PASS Favorite folder and note")

    def schema(route):
        response = route.fetch()
        route.fulfill(response=response, json={**response.json(), "bank_history": True})

    page.route("**/v1/schema", schema)
    page.route(
        "**/v1/bank_history",
        lambda route: route.fulfill(
            json={
                "status": "ok",
                "skipped": 0,
                "items": [
                    {
                        "kind": "Expense",
                        "reference": "1",
                        "title": "Example payment",
                        "data": {
                            "amount_minor": 900,
                            "currency": "RUB",
                            "date": "2026-03-07",
                        },
                    },
                    {
                        "kind": "Income",
                        "reference": "2",
                        "title": "Example refund",
                        "data": {"amount_minor": 450, "currency": "RUB", "date": "2026-03-07"},
                    },
                ],
            }
        ),
    )
    visit("finance")
    page.reload()
    page.get_by_text("History", exact=True).first.click()
    page.get_by_text("Banks", exact=True).first.click()
    payment = page.get_by_text("Example payment", exact=True)
    expect(payment).to_be_visible()
    bank = page.get_by_role("region", name="Bank history")
    expect(bank.get_by_text("Example refund", exact=True)).to_be_visible()
    expect(bank.locator('h2 time[datetime="2026-03-07"]')).to_have_count(1)
    assert payment.evaluate("el => !el.closest('button, a, [role=button]')")
    page.get_by_text("LifeOS", exact=True).last.click()
    expect(payment).to_have_count(0)
    print("PASS Bank history and separate LifeOS ledger")
    visit("favorites")
    page.locator("main").get_by_text("Synthetic project", exact=True).first.click()
    expect(page.locator(".project-view")).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    with page.expect_response("**/v1/archive") as archive:
        page.get_by_label("Project options", exact=True).select_option(
            label="Archive project"
        )
    assert archive.value.ok and archive.value.json()["record"]["archived_at"]
    expect(page.locator(".project-view")).to_have_count(0)
    print("PASS project archive from project options")

    def seed(kind, title, data, key):
        response = page.evaluate("""async args => (await fetch('/api/lifeos/v1/create', {
            method:'POST', headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
            body: JSON.stringify(args)
        })).json()""", dict(kind=kind, title=title, data=data, mutation_key="workspace_seed_"+key))
        assert response["status"] == "ok", response

    for index, (title, folder) in enumerate([
        ("Top note", ""), ("Parent note", "Tree"), ("Child note", "Tree/Branch"),
        ("Sibling note", "Sibling"),
    ]):
        data = {"date":"2026-03-07","body":"Synthetic"}
        if folder:
            data["folder"] = folder
        seed("JournalEntry", title, data, "note_"+str(index))
    visit("journal")
    page.reload()
    expect(button("Top note")).to_be_visible()
    button("Collapse all folders").tap()
    button("Tree").tap()
    expect(button("Top note")).to_be_visible()
    expect(button("Sibling")).to_be_visible()
    expect(button("Parent note")).to_be_visible()
    expect(button("Child note")).to_have_count(0)
    button("Tree/Branch").tap()
    button("Sibling").tap()
    for title in ("Top note", "Parent note", "Child note", "Sibling note"):
        expect(button(title)).to_be_visible()
    button("Tree").tap()
    expect(button("Child note")).to_have_count(0)
    expect(button("Sibling note")).to_be_visible()
    expect(button("Top note")).to_be_visible()
    button("Expand Tree").tap()
    expect(button("Child note")).to_be_visible()
    print("PASS nested note disclosure preserves siblings, parent and root")

    for index in range(20):
        seed("Task", "Inbox scroll "+str(index), {"status":"todo"}, "scroll_"+str(index))
    visit("inbox")
    page.reload()
    expect(page.get_by_text("Inbox scroll 19",exact=True)).to_be_visible()
    header = page.locator(".inbox-header")
    title = header.locator("h1")
    large = page.locator(".inbox-large-title")
    expect(page.locator(".app-shell")).to_have_css("background-color", "rgb(0, 0, 0)")
    def assert_header():
        assert abs(header.bounding_box()["y"]) < 1
        assert header.evaluate("""node => {
            const style=getComputedStyle(node,'::before');
            const filter=style.backdropFilter || style.webkitBackdropFilter;
            const mask=style.maskImage || style.webkitMaskImage;
            const ctx=document.createElement('canvas').getContext('2d');
            ctx.fillStyle=style.backgroundColor;
            ctx.fillRect(0,0,1,1);
            const alpha=ctx.getImageData(0,0,1,1).data[3]/255;
            return filter.includes('blur(16px)') && mask.includes('linear-gradient') &&
                alpha>0 && alpha<=0.22 && style.pointerEvents==='none';
        }""")
    def assert_expanded():
        assert_header()
        assert abs(large.bounding_box()["y"] - header.bounding_box()["height"]) < 1
        expect(header.locator(".header-title")).to_have_css("opacity","0")
        expect(large).to_have_css("opacity","1")
    assert_expanded()
    page.emulate_media(contrast="more")
    try:
        assert header.evaluate("""node => {
            const bar = getComputedStyle(node, '::before');
            const nav = getComputedStyle(document.querySelector('.mobile-nav'));
            return matchMedia('(prefers-contrast: more)').matches &&
                bar.backgroundColor === 'rgb(0, 0, 0)' &&
                (bar.maskImage || bar.webkitMaskImage) === 'none' &&
                (bar.backdropFilter || bar.webkitBackdropFilter) === 'none' &&
                (nav.backdropFilter || nav.webkitBackdropFilter) === 'none';
        }""")
    finally:
        page.emulate_media(contrast="no-preference")
    assert_expanded()
    page.evaluate("window.scrollTo(0,24)")
    page.wait_for_function("window.scrollY===24")
    expect(header.locator(".header-title")).to_have_css("opacity","0")
    assert_header()
    for distance in (100,450):
        page.evaluate("y => window.scrollTo(0,y)",distance)
        page.wait_for_function("y => window.scrollY===y",arg=distance)
        expect(header.locator(".header-title")).to_have_css("opacity","1")
        expect(large).to_have_css("opacity","0")
        assert_header()
        assert abs(title.bounding_box()["x"] + title.bounding_box()["width"]/2 - page.viewport_size["width"]/2) < 1
    page.evaluate("window.scrollTo(0,0)")
    page.wait_for_function("window.scrollY===0")
    assert_expanded()
    print("PASS Inbox large title, blurred header, centered title and reverse scroll")
    page.set_viewport_size({"width":390, "height":510})
    visit("week")
    expect(page.locator(".week-day-jump")).to_be_visible()
    week = page.locator(".week-header")
    large = page.locator(".page-heading-title")
    expect(large).to_have_css("opacity","1")
    page.evaluate("window.scrollTo(0,120)")
    expect(week.locator(".header-title")).to_have_css("opacity","1")
    expect(large).to_have_css("opacity","0")
    assert week.evaluate("""el => {
        const header = el.getBoundingClientRect();
        const text = el.querySelector('[data-week-range]').getBoundingClientRect();
        const style = getComputedStyle(el, '::before');
        return text.top > el.querySelector('h1').getBoundingClientRect().bottom &&
            text.bottom <= header.bottom - 16 && style.backgroundImage.includes('linear-gradient');
    }""")
    page.evaluate("window.scrollTo(0,0)")
    expect(large).to_have_css("opacity","1")
    print("PASS two-row Week toolbar stays separate from the scrolling title")
    inbox_tab = nav.get_by_role("button", name="Inbox", exact=True)
    week_tab = nav.get_by_role("button", name="Week", exact=True)
    week_range = week.locator("[data-week-range]")
    current = week_range.inner_text()
    button("Next week").tap()
    expect(week_range).not_to_have_text(current)
    selected = week_range.inner_text()
    page.evaluate("window.scrollTo(0,120)")
    expect(week.locator(".header-title")).to_have_css("opacity","1")
    scroll_root = page.locator("html")
    expect(scroll_root).to_have_js_property("scrollTop",120)
    inbox_tab.tap()
    expect(page.get_by_text("Inbox scroll 19",exact=True)).to_be_visible()
    page.evaluate("window.scrollTo(0,320)")
    expect(header.locator(".header-title")).to_have_css("opacity","1")
    week_tab.tap()
    expect(week_range).to_have_text(selected)
    expect(scroll_root).to_have_js_property("scrollTop",120)
    page.go_back()
    expect(header.locator(".header-title")).to_have_css("opacity","1")
    expect(scroll_root).to_have_js_property("scrollTop",320)
    history = page.evaluate("history.length")
    inbox_tab.tap()
    expect(scroll_root).to_have_js_property("scrollTop",0)
    assert page.evaluate("history.length") == history
    assert_expanded()
    print("PASS tab history retains scroll and selected week, reselect returns to the top")
    original = "Inbox scroll 0"
    button("Complete " + original).tap()
    notice = page.locator(".notice")
    undo = notice.get_by_role("button", name="Undo", exact=True)
    expect(undo).to_be_visible()
    button("Quick add task").tap()
    sheet.get_by_role("textbox", name="Task name").fill("Independent new task")
    sheet.get_by_role("button", name="Add task", exact=True).tap()
    expect(sheet).to_have_count(0)
    expect(notice.get_by_text("Changes saved", exact=True)).to_be_visible()
    expect(notice.get_by_text("Task completed", exact=True)).to_be_visible()
    expect(notice).to_contain_text(original)
    expect(undo).to_have_accessible_description("Undo completion of " + original)
    undo.tap()
    expect(button("Complete " + original)).to_be_visible()
    expect(button("Independent new task")).to_be_visible()
    print("PASS Undo identifies and restores the completed task after another save")

    page.set_viewport_size({"width": 320, "height": 568})
    visit("calendar")
    expect(page.locator(".month-grid")).to_be_visible()
    page.evaluate("document.documentElement.style.fontSize = '200%'")
    assert page.evaluate("""() => {
        const root = document.documentElement;
        const buttons = document.querySelectorAll(
            '.calendar-view > .planning-toolbar button, .calendar-modes button, .month-grid > strong'
        );
        return root.scrollWidth <= root.clientWidth && buttons.length >= 13 &&
          [...buttons].every(button => button.scrollWidth <= button.clientWidth + 1);
    }"""), "Large calendar text must fit the viewport and each control"
    print("PASS calendar at double text size on a narrow phone")

    visit("tasks")
    filters = page.locator(".filters-page")
    expect(filters.locator(".task-row-title").first).to_be_visible()
    assert filters.evaluate("""root => {
        const labels = [...root.querySelectorAll('.parameter-strip label > span span')];
        return labels.length >= 6 && labels.every(label => label.scrollWidth <= label.clientWidth + 1);
    }"""), "Filter labels must remain readable at double text size"
    row = filters.locator(".task-row-inner").first
    assert row.evaluate("""row => {
        const title = row.querySelector('.task-row-name'), style = getComputedStyle(title);
        const firstLine = parseFloat(style.lineHeight);
        const check = row.querySelector('.task-row-check').getBoundingClientRect();
        const center = title.getBoundingClientRect().top + firstLine / 2;
        return parseFloat(style.fontSize) >= 30 && firstLine >= 1.2 * parseFloat(style.fontSize) &&
            Math.abs(center - check.top - check.height / 2) < 2;
    }"""), "The task check must line up with the enlarged first line"
    print("PASS large task labels and check alignment")

    page.clock.set_fixed_time("2026-12-03T11:00:00Z")
    visit("week")
    page.reload()
    expect(week_range).to_have_text("30 Nov – 6 Dec 2026")
    page.evaluate("document.documentElement.style.fontSize = '200%'")
    days = page.locator(".week-day-jump")
    expect(days).to_be_visible()
    initial_top = days.bounding_box()["y"]
    next_week = button("Next week")
    resting_color = next_week.evaluate("el => getComputedStyle(el).backgroundColor")
    for expected in ["7–13 Dec 2026", "14–20 Dec 2026", "21–27 Dec 2026", "28 Dec 2026 – 3 Jan 2027"]:
        next_week.tap()
        expect(week_range).to_have_text(expected)
        expect(next_week).to_have_css("background-color", resting_color)
        assert abs(days.bounding_box()["y"] - initial_top) < 2, expected
        assert week_range.evaluate("""label => {
            const box = label.parentElement.getBoundingClientRect();
            const text = label.getBoundingClientRect();
            return text.left >= box.left - 1 && text.right <= box.right + 1 &&
                text.top >= box.top - 1 && text.bottom <= box.bottom + 1;
        }"""), expected
    print("PASS stable week navigation across year and month boundaries at double text size")
    browser.close()
