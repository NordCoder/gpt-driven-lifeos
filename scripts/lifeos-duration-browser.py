"""Verify the reversible workspace style and the shared duration editor."""
import sys
from playwright.sync_api import expect, sync_playwright


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def check(browser, mobile):
    platform = "mobile" if mobile else "desktop"
    page = browser.new_page(viewport={"width": 390 if mobile else 1440, "height": 850},
                            has_touch=mobile, is_mobile=mobile)
    page.set_default_timeout(10000)
    root = sys.argv[1] + "/lifeos#"
    page.goto(root + ("browse" if mobile else "inbox"))
    html = page.locator("html")
    expect(html).to_have_attribute("data-appearance", "burgundy")
    nav = page.locator(".main-scroll-browse" if mobile else ".sidebar")
    if not mobile:
        button(nav, "More").click()
    switch = nav.get_by_role("switch", name="Burgundy")
    switch.click()
    expect(html).to_have_attribute("data-appearance", "classic")
    page.reload()
    expect(html).to_have_attribute("data-appearance", "classic")
    if not mobile:
        button(nav, "More").click()
    switch.click()
    expect(html).to_have_attribute("data-appearance", "burgundy")

    if not mobile:
        page.set_viewport_size({"width": 790, "height": 780})
        expect(nav.locator(".sidebar-date")).to_be_hidden()
        page.set_viewport_size({"width": 1440, "height": 850})
        expect(nav.locator(".sidebar-date")).to_be_visible()

    page.goto(root + "calendar")
    button(page.locator(".calendar-modes"), "Day").click()
    timeline = page.locator(".calendar-timeline.is-day")
    slot = timeline.locator('[data-hour="9"] .timeline-add')
    title = platform + " duration test"
    description = "Review design notes and check the new task details. " * 8
    slot.click(position={"x": slot.bounding_box()["width"] - 12, "y": 12})
    form = page.get_by_role("dialog", name="Create task", exact=True)
    form.get_by_role("textbox", name="Task name", exact=True).fill(title)
    button(form, "Description").click()
    form.get_by_role("textbox", name="Description", exact=True).fill(description)
    expect(form.locator(".quick-add-footer > span")).to_have_count(0)
    button(form, "Duration").click()
    panel = form.get_by_role("group", name="Duration", exact=True)
    minutes = panel.get_by_label("Minutes")
    if mobile:
        assert minutes.evaluate("""el => el.clientHeight >= 42 &&
            parseFloat(getComputedStyle(el).fontSize) >= 16""")
    minutes.fill("10081")
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(form.locator('.quick-add-footer [type="submit"]')).to_be_disabled()
    button(panel, "1h 30m").click()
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
        other = timeline.locator(".timeline-block").filter(has_text="desktop duration test")
        left, right = sorted([block.bounding_box(), other.bounding_box()], key=lambda r: r["x"])
        assert left["x"] + left["width"] <= right["x"] + 1
    # The occupied hour remains actionable even with a block spanning the slot.
    slot.click(position={"x": slot.bounding_box()["width"] - 12, "y": 12}, trial=True)

    page.goto(root + "inbox")
    row = page.locator('.task-row[data-task-id="' + record["id"] + '"]')
    preview = row.locator(".task-row-description")
    expect(preview).to_have_text(description.strip())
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
            field.get_by_label("Minutes").fill(str(value))
        else:
            button(field, "No duration").click()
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
