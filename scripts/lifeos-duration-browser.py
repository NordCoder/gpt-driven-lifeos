"""Verify accent preferences and the shared duration editor."""
import re
import sys
from playwright.sync_api import expect, sync_playwright


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def assert_primary(button):
    expect(button).to_be_enabled()
    expect(button).to_have_css("color", "rgb(255, 255, 255)")
    expect(button).to_have_css("opacity", "1")
    assert button.evaluate("""el => {
        const s=getComputedStyle(el);
        return ['rgb(181, 38, 81)', 'rgb(197, 43, 89)'].includes(s.backgroundColor);
    }"""), "Active confirmations should use the saturated accent"


def check_clock(page, timeline):
    marker = timeline.locator(".timeline-now")
    scroller = page.locator(".calendar-timeline-scroll")
    start = scroller.evaluate("el => el.scrollTop")
    for minute in [15, 42]:
        now = page.evaluate("""minute => {
            const now = new Date();
            now.setHours(10, minute, 0, 0);
            return now.toISOString();
        }""", minute)
        page.clock.set_fixed_time(now)
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(marker).to_have_count(1)
        page.wait_for_function("""minute => {
            const line = document.querySelector('.timeline-now').getBoundingClientRect();
            const row = document.querySelector('[data-hour="10"]').getBoundingClientRect();
            return Math.abs(line.y + line.height/2 - row.y - row.height*minute/60) < 1;
        }""", arg=minute)
        expect(marker).to_have_css("pointer-events", "none")
        assert scroller.evaluate("el => el.scrollTop") == start
    button(page, "Next day").click()
    expect(marker).to_have_count(0)
    button(page.locator(".planning-navigation"), "Today").click()
    expect(marker).to_have_count(1)


def check_week_navigation(page):
    button(page.locator(".calendar-modes"), "Week").click()
    week = page.locator(".calendar-timeline-scroll")
    selected = week.locator('.timeline-day-heading[aria-pressed="true"]')
    expect(selected).to_be_visible()
    assert selected.evaluate("""el => {
        const view = el.closest('.calendar-timeline-scroll');
        const rect = el.getBoundingClientRect();
        const axis = view.querySelector('.timeline-hour-label').getBoundingClientRect();
        return rect.left >= axis.right - 1 && rect.right <= axis.left + view.clientWidth + 1;
    }""")
    # The grid has 168 creation buttons but only one hourly Tab stop.
    current = week.locator('[data-hour] .timeline-add[tabindex="0"]')
    expect(current).to_have_count(1)
    current.focus()
    initial = current.evaluate("el => el.closest('[data-day]').dataset.day")
    assert initial == selected.locator("time").get_attribute("datetime")
    current.press("ArrowDown")
    expect(week.locator('[data-hour="10"] .timeline-add:focus')).to_have_count(1)
    first = week.locator(".timeline-day-heading time").first.get_attribute("datetime")
    current.press("ArrowRight" if initial == first else "ArrowLeft")
    assert current.evaluate("el => el.closest('[data-day]').dataset.day") != initial
    for key, hour in (("End", 23), ("Home", 0)):
        current.press(key)
        focused = week.locator(f'[data-hour="{hour}"] .timeline-add:focus')
        expect(focused).to_have_count(1)
        assert focused.evaluate("""el => {
            const rect = el.getBoundingClientRect();
            const view = el.closest('.calendar-timeline-scroll');
            return rect.top >= view.querySelector('.timeline-sticky').getBoundingClientRect().bottom - 1 &&
                rect.bottom <= view.getBoundingClientRect().bottom + 1;
        }""")

    current.press("Enter")
    dialog = page.get_by_role("dialog", name="Create task", exact=True)
    expect(button(dialog, "Scheduled")).to_contain_text("00:00")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)


def check_mobile_grid(page):
    layers = button(page, "Calendar layers")
    layers.tap()
    menu = page.get_by_role("group", name="Calendar layers")
    for choice in ("Deadlines", "Scheduled"):
        toggle = button(menu, choice)
        enabled = toggle.get_attribute("aria-pressed") == "true"
        toggle.tap()
        expect(toggle).to_have_attribute("aria-pressed", str(not enabled).lower())
        toggle.tap()
        expect(toggle).to_have_attribute("aria-pressed", str(enabled).lower())
    page.keyboard.press("Escape")
    expect(menu).to_have_count(0)
    expect(layers).to_be_focused()

    for width, height in ((320, 568), (390, 664), (568, 320), (667, 375), (844, 390), (390, 850)):
        page.set_viewport_size({"width": width, "height": height})
        for mode in ("Day", "Week"):
            button(page.locator(".calendar-modes"), mode).tap()
            page.evaluate("window.scrollTo(0,0)")
            grid = page.locator(".calendar-timeline-scroll")
            grid.evaluate("el => el.scrollTop = el.scrollHeight")
            page.wait_for_function("""() => {
                const grid = document.querySelector('.calendar-timeline-scroll');
                const top = Math.max(grid.getBoundingClientRect().top,
                    grid.querySelector('.timeline-sticky').getBoundingClientRect().bottom,
                    grid.querySelector('.timeline-head').getBoundingClientRect().bottom);
                const end = grid.querySelector('[data-hour="23"]').getBoundingClientRect();
                const bar = document.querySelector('.mobile-nav').getBoundingClientRect();
                const bottom = bar.height ? bar.top : innerHeight;
                return grid.getBoundingClientRect().bottom <= bottom &&
                    end.top >= top && end.bottom <= bottom &&
                    document.documentElement.scrollWidth <= innerWidth && !window.scrollY;
            }""")
            assert grid.evaluate("""grid => {
                const row = grid.querySelector('[data-hour="23"]');
                const axis = row.querySelector('.timeline-hour-label').getBoundingClientRect();
                const hit = document.elementFromPoint(axis.right + 8, axis.bottom - 4);
                return Boolean(hit?.closest('[data-hour="23"] .timeline-add'));
            }"""), (width, height, mode)
    print("PASS calendar layers and reachable last hour above mobile navigation")


def check(browser, mobile):
    platform = "mobile" if mobile else "desktop"
    page = browser.new_page(viewport={"width": 390 if mobile else 1440, "height": 850},
                            has_touch=mobile, is_mobile=mobile)
    page.set_default_timeout(10000)
    root = sys.argv[1] + "/lifeos#"
    page.goto(root + ("browse" if mobile else "inbox"))
    html = page.locator("html")
    expect(html).to_have_attribute("data-accent", "burgundy")
    nav = page.locator(".main-scroll-browse" if mobile else ".sidebar")
    if not mobile:
        button(nav, "More").click()
    trigger = button(nav, "Accent color")
    menu = page.get_by_role("group", name="Accent color", exact=True)
    expect(trigger).to_be_visible()
    stable = """el => {
        const style=getComputedStyle(el);
        return ['--color-canvas', '--color-surface-panel', '--color-surface-rail',
                '--color-date-overdue', '--color-priority-high', '--layout-list',
                '--layout-header', '--layout-sidebar'].map(key=>style.getPropertyValue(key));
    }"""
    baseline = html.evaluate(stable)
    initial = html.evaluate("el=>getComputedStyle(el).getPropertyValue('--color-action-bg')")
    trigger.click()
    expect(menu.locator("button")).to_have_count(9)
    expect(button(menu, "Burgundy")).to_have_attribute("aria-pressed","true")
    # Another open tab may change the accent while a keyboard user browses.
    violet = button(menu, "Violet")
    violet.focus()
    swatch = violet.locator('[data-accent="violet"]').element_handle()
    page.evaluate("""window.dispatchEvent(new StorageEvent('storage',
        {key: 'lifeos.accent', newValue: 'violet'}))""")
    expect(violet).to_have_attribute("aria-pressed", "true")
    expect(violet).to_be_focused()
    assert swatch.evaluate("node => node.isConnected")
    page.keyboard.press("Escape")
    expect(menu).to_have_count(0)
    trigger.click()
    button(menu, "Blue").click()
    expect(html).to_have_attribute("data-accent", "blue")
    assert html.evaluate(stable)==baseline
    assert html.evaluate("el=>getComputedStyle(el).getPropertyValue('--color-action-bg')") != initial
    page.reload()
    expect(html).to_have_attribute("data-accent", "blue")
    if not mobile:
        button(nav, "More").click()
    trigger.click()
    expect(button(menu, "Blue")).to_have_attribute("aria-pressed","true")
    button(menu, "Burgundy").click()
    expect(html).to_have_attribute("data-accent", "burgundy")
    assert html.evaluate(stable)==baseline

    if not mobile:
        page.set_viewport_size({"width": 790, "height": 780})
        expect(nav.locator(".sidebar-date")).to_be_hidden()
        page.set_viewport_size({"width": 1440, "height": 850})
        expect(nav.locator(".sidebar-date")).to_be_visible()

    page.goto(root + "calendar")
    if mobile:
        quick_add = page.locator(".calendar-view [data-page-add]")
        expect(quick_add).to_be_visible()
        assert quick_add.evaluate("""button => {
            const modes = document.querySelector('.calendar-modes').getBoundingClientRect();
            const r = button.getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 && modes.right <= r.left &&
                Math.abs((r.top+r.bottom) - (modes.top+modes.bottom)) < 2;
        }"""), "Month quick add must stay in the period toolbar, clear of agenda buttons"
    button(page.locator(".calendar-modes"), "Day").click()
    timeline = page.locator(".calendar-timeline.is-day")
    if mobile:
        quick_add = page.locator(".calendar-view [data-page-add]")
        expect(quick_add).to_be_visible()
        assert quick_add.evaluate("""button => {
            const grid = document.querySelector('.calendar-timeline-scroll').getBoundingClientRect();
            const r = button.getBoundingClientRect();
            return r.width >= 44 && r.height >= 44 && r.bottom <= grid.top && r.right <= innerWidth;
        }""")
    check_clock(page, timeline)
    slot = timeline.locator('[data-hour="9"] .timeline-add')
    desktop_title = "Презентация"
    title = "Подготовить черновик отчёта для встречи" if mobile else desktop_title
    description = "Review design notes and check the new task details. " * 8
    slot.click(position={"x": slot.bounding_box()["width"] - 12, "y": 12})
    form = page.get_by_role("dialog", name="Create task", exact=True)
    task_name = form.get_by_role("textbox", name="Task name", exact=True)
    task_name.fill(title)
    assert_primary(button(form, "Add task"))
    assert task_name.evaluate("""field => {
        const selected = getComputedStyle(field, '::selection');
        const sample = document.createElement('span');
        sample.style.backgroundColor = 'var(--color-action-bg)';
        sample.style.color = 'var(--color-action-text)';
        field.parentNode.append(sample);
        const expected = getComputedStyle(sample);
        const matches = selected.backgroundColor === expected.backgroundColor &&
            selected.color === expected.color;
        sample.remove();
        return matches;
    }"""), "Selected text should use the current high-contrast accent pair"
    button(form, "Description").click()
    form.get_by_role("textbox", name="Description", exact=True).fill(description)
    expect(form.locator(".quick-add-footer > span")).to_have_count(0)
    button(form, "Priority").click()
    choices = form.locator(".quick-add-priority-list")
    expect(choices).to_be_visible()
    assert choices.evaluate("""el => {
        const probe = document.createElement('span');
        el.append(probe);
        const color = key => {
            probe.style.color = 'var(--color-' + key + ')';
            return getComputedStyle(probe).color;
        };
        const match = ['urgent','high','normal','low'].every(level =>
            getComputedStyle(el.querySelector('.priority-'+level+' svg')).color === color('priority-'+level));
        const active = getComputedStyle(el.querySelector('[aria-pressed=true] b')).color === color('accent');
        probe.remove();
        return match && active;
    }""")
    button(form, "Close Priority options").click()
    button(form, "Duration").click()
    panel = form.get_by_role("group", name="Duration", exact=True)
    minutes = panel.get_by_label("Minutes")
    if mobile:
        assert minutes.evaluate("""el => el.clientHeight >= 42 &&
            parseFloat(getComputedStyle(el).fontSize) >= 16""")
    end = panel.get_by_label("Ends at", exact=True)
    expect(end).to_have_value("")
    end.fill("10:45")
    expect(minutes).to_have_value("105")
    end.fill("00:15")
    expect(minutes).to_have_value("915")
    assert end.evaluate('el => el.closest("label").innerText.trim() !== "Ends at"')
    minutes.fill("2880")
    expect(panel.locator("time")).to_have_text("09:00")
    minutes.fill("10081")
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(form.locator('.quick-add-footer [type="submit"]')).to_be_disabled()
    button(panel, "1h 30m").click()
    expect(end).to_have_value("10:30")
    button(panel, "Close Duration options").click()
    with page.expect_response(lambda r: r.url.endswith("/api/lifeos/v1/create")) as created:
        button(form, "Add task").click()
    record = created.value.json()["record"]
    assert record["data"]["estimate_minutes"] == 90
    block = timeline.locator(".timeline-block").filter(has_text=title)
    expect(block).to_contain_text("09:00 – 10:30")
    hour = timeline.locator('[data-hour="9"]').bounding_box()["height"]
    assert abs(block.bounding_box()["height"] - 1.5 * hour) < 1
    if mobile:
        other = timeline.locator(".timeline-block").filter(has_text=desktop_title)
        # The desktop pass cleared its duration. Only the taller task should wrap.
        expect(other.locator(".timeline-entry > span")).to_have_css("white-space", "nowrap")
        assert block.evaluate("""block => {
            const title = block.querySelector('.timeline-entry > span');
            const time = block.querySelector('.timeline-entry > small');
            const rect = title.getBoundingClientRect();
            return rect.height > parseFloat(getComputedStyle(title).lineHeight) * 1.5 &&
                rect.bottom <= time.getBoundingClientRect().top + 1 &&
                time.getBoundingClientRect().bottom <= block.getBoundingClientRect().bottom;
        }""")
        left, right = sorted([block.bounding_box(), other.bounding_box()], key=lambda r: r["x"])
        assert left["x"] + left["width"] <= right["x"] + 1
    # The occupied hour remains actionable even with a block spanning the slot.
    slot.click(position={"x": slot.bounding_box()["width"] - 12, "y": 12}, trial=True)

    check_week_navigation(page)
    if mobile:
        check_mobile_grid(page)
    else:
        page.set_viewport_size({"width": 1100, "height": 780})
        label = page.locator(".timeline-block .timeline-entry > span").filter(has_text=desktop_title)
        expect(label).to_have_text(desktop_title)
        assert label.evaluate("""el => {
            const line = parseFloat(getComputedStyle(el).lineHeight);
            return el.offsetHeight <= Math.ceil(line) && el.scrollWidth <= el.clientWidth;
        }"""), "A short title must fit without its final character wrapping alone"
        page.set_viewport_size({"width": 1440, "height": 850})
    page.goto(root + "inbox")
    row = page.locator('.task-row[data-task-id="' + record["id"] + '"]')
    preview = row.locator(".task-row-description")
    expect(preview).to_have_text(description.strip())
    expect(button(row, title)).to_have_accessible_description(
        re.compile("^" + re.escape(description.strip()) + r"\s+.*09:00")
    )
    assert preview.evaluate("""el => el.scrollWidth > el.clientWidth &&
        getComputedStyle(el).textOverflow === 'ellipsis' &&
        document.documentElement.scrollWidth <= innerWidth + 1""")
    button(row, title).click()
    detail = page.locator("." + platform + "-task-view")
    for before, value in ((90, 55), (55, None)):
        button(detail, "Duration").click()
        field = page.locator(f'.{platform}-task-field[data-{platform}-field="duration"]')
        expect(field.get_by_label("Minutes")).to_have_value(str(before))
        if value:
            field.get_by_label("Minutes").fill("65")
            expect(field.get_by_label("Ends at")).to_have_value("10:05")
            field.get_by_label("Ends at").fill("09:55")
            expect(field.get_by_label("Minutes")).to_have_value(str(value))
        else:
            button(field, "No duration").click()
        assert_primary(button(field, "Done"))
        with page.expect_response(lambda r: r.url.endswith("/api/lifeos/v1/update")) as saved:
            button(field, "Done").click()
        assert saved.value.request.post_data_json["data"] == {"estimate_minutes": value}
        assert saved.value.json()["record"]["data"]["scheduled_at"] == record["data"]["scheduled_at"]
        expect(field).to_have_count(0)
    page.close()
    print("PASS workspace style, description and timed duration", platform, flush=True)


with sync_playwright() as pw:
    for engine, mobile in ((pw.chromium, False), (pw.webkit, True)):
        browser = engine.launch()
        try:
            check(browser, mobile)
        finally:
            browser.close()
