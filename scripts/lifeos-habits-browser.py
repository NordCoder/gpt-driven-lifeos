"""Habit lifecycle on the isolated active UI fixture."""
import sys
from playwright.sync_api import sync_playwright, expect

def assert_plain_habit(page, title):
    row = page.locator(".habit-title").filter(has_text=title)
    expect(row).to_be_visible()
    assert row.evaluate("""el => {
        const style = getComputedStyle(el);
        return style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
          style.borderTopWidth === '0px' && el.clientHeight >= 44 &&
          !el.closest('.browse-card') && el.scrollWidth <= el.clientWidth + 1;
    }""")


with sync_playwright() as pw:
    for engine, width in [(pw.chromium, 1200), (pw.webkit, 375)]:
        browser = engine.launch()
        page = browser.new_page(viewport={"width": width, "height": 812}, has_touch=width < 760,
                                timezone_id="Europe/Moscow")
        page.set_default_timeout(6000)
        page.clock.set_fixed_time("2026-11-30T12:15:00Z")
        page.goto(sys.argv[1] + "/lifeos#habits")
        title = "Read " + engine.name
        page.get_by_role("button", name="New habit").click()
        dialog = page.get_by_role("dialog", name="Create habit")
        dialog.get_by_label("Title", exact=True).fill(title)
        dialog.get_by_label("After / where").fill("After breakfast")
        dialog.get_by_label("Daily target").fill("2")
        dialog.get_by_label("Reminder time").fill("12:45")
        dialog.get_by_role("button", name="Create", exact=True).click()
        expect(dialog).to_have_count(0)
        check = page.get_by_role("button", name="Log " + title, exact=True)
        assert_plain_habit(page, title)
        page.get_by_role("button", name="New habit").click()
        single = "Walk outside " + engine.name
        dialog.get_by_label("Title", exact=True).fill(single)
        dialog.get_by_role("button", name="Create", exact=True).click()
        expect(dialog).to_have_count(0)
        mine = page.locator(".habit-row").filter(has_text=engine.name)
        expect(mine).to_have_count(2)
        expect(mine.first.locator(".habit-title")).to_contain_text(title)
        header = page.locator(".habit-weekdays")
        expect(header).to_have_count(1)
        expect(header.locator("time")).to_have_count(7)
        expect(header.locator('time[aria-current="date"]')).to_have_attribute("datetime","2026-11-30")
        for size in ([1200, 780] if width > 760 else [375, 320]):
            page.set_viewport_size({"width":size, "height":812})
            assert page.evaluate("""() => {
                const h = [...document.querySelectorAll('.habit-weekdays time')];
                const rows = [...document.querySelectorAll('.habit-row')];
                const center = el => {
                    const r=el.getBoundingClientRect();
                    return r.x+r.width/2;
                };
                return document.documentElement.scrollWidth <= innerWidth+1 && rows.every(row=>{
                    const actions = [...row.querySelectorAll('.habit-actions button')];
                    if (actions.some(el => el.getBoundingClientRect().right > row.getBoundingClientRect().right + 1 ||
                        el.offsetWidth < 44 || el.scrollWidth > el.clientWidth + 1)) return false;
                    const cells = [...row.querySelectorAll('.habit-grid button')];
                    return cells.length === 7 && cells.every((cell,i) =>
                        cell.offsetHeight>=44 && cell.offsetWidth>=40 &&
                        Math.abs(center(cell) - center(h[i])) < 1);
                });
            }"""), size
        page.set_viewport_size({"width":width, "height":812})
        one = page.get_by_role("button", name="Log " + single, exact=True)
        expect(one).to_have_count(1)
        expect(one).to_have_attribute("aria-current","date")
        with page.expect_response("**/api/lifeos/v1/update") as done:
            one.click()
        assert done.value.ok
        expect(one).to_have_attribute("aria-pressed","true")
        expect(one.locator(".habit-mark")).to_have_css("color", "rgb(255, 255, 255)")
        expect(mine.locator(".habit-grid button[disabled]")).to_have_count(12)
        page.clock.set_fixed_time("2026-12-01T10:00:00Z")
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(header.locator('time[aria-current="date"]')).to_have_attribute("datetime","2026-12-01")
        expect(one).to_have_attribute("aria-pressed","false")
        yesterday = page.get_by_role("button", name="2026-11-30 · " + single + " · 1 / 1", exact=True)
        expect(yesterday).to_have_attribute("aria-pressed","true")
        with page.expect_response("**/api/lifeos/v1/update") as corrected:
            yesterday.click()
        assert corrected.value.ok
        expect(page.get_by_role("button", name="2026-11-30 · " + single + " · 0 / 1", exact=True)).to_have_attribute("aria-pressed","false")
        for value in (1, 2):
            with page.expect_response("**/api/lifeos/v1/update") as result:
                check.click()
            assert result.value.ok
            expect(check).to_have_attribute("aria-pressed", "true" if value == 2 else "false")
        page.reload()
        expect(check).to_have_attribute("aria-pressed", "true")
        # A tap on an achieved multi-count day must not discard all repetitions.
        cell = mine.first.locator(".habit-grid button[aria-current=date]")
        expect(cell).to_have_attribute("aria-pressed", "true")
        cell.click()
        count_editor = page.get_by_role("dialog", name="1 Dec 2026", exact=True)
        amount = count_editor.get_by_label("Habit count", exact=True)
        expect(amount).to_be_focused()
        expect(amount).to_have_value("2")
        amount.fill("1.5")
        expect(count_editor.get_by_role("button", name="Save", exact=True)).to_be_disabled()
        page.keyboard.press("Escape")
        expect(cell).to_be_focused()
        expect(cell).to_have_attribute("aria-pressed", "true")
        cell.click()
        count_editor.get_by_role("button", name="Decrease count").click()
        expect(amount).to_have_value("1")
        with page.expect_response("**/api/lifeos/v1/update") as adjustment:
            count_editor.get_by_role("button", name="Save", exact=True).click()
        values = adjustment.value.json()["record"]["data"]["habit"]["months"]
        assert values["2026-12"] == [1]
        expect(check).to_have_text("1/2")
        expect(check).to_be_enabled()
        with page.expect_response("**/api/lifeos/v1/update") as increase:
            check.click()
        assert increase.value.ok
        expect(check).to_have_text("2/2")
        page.emulate_media(reduced_motion="reduce")
        page.get_by_role("button", name="Month", exact=True).click()
        expect(header).to_have_count(0)
        period=page.get_by_role("group", name="Habit period", exact=True)
        assert period.evaluate("""el => {
            const marker = getComputedStyle(el, '::before');
            const selected = el.querySelector('button[aria-pressed=true]').getBoundingClientRect();
            const x = el.getBoundingClientRect().left + parseFloat(marker.left) +
                new DOMMatrix(marker.transform).m41;
            return marker.transitionDuration === '0s' && Math.abs(x - selected.left) < 1 &&
                Math.abs(parseFloat(marker.width) - selected.width) < 1;
        }"""), "The selected segment should move immediately with reduced motion"
        page.emulate_media(reduced_motion="no-preference")
        expect(mine.locator(".habit-grid button[aria-current=date]")).to_have_count(2)
        expect(page.get_by_role("button", name="Week", exact=True).last).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        page.get_by_role("button", name="Decrease " + title).click()
        expect(check).to_have_text("1/2")
        page.get_by_role("button", name="Previous period").click()
        expect(check).to_have_count(0)
        period = page.locator(".habit-period")
        expect(period).to_have_accessible_name(period.inner_text())
        expect(period).to_have_accessible_description("Return to today")
        period.click()
        expect(check).to_have_text("1/2")
        page.goto(sys.argv[1] + "/lifeos#today")
        expect(page.locator(".today-habits")).to_contain_text(title)
        titles = page.locator(".today-habits .habit-title").filter(has_text=engine.name)
        expect(titles).to_have_count(2)
        expect(titles.first).to_contain_text(title)
        expect(page.get_by_text("Nothing scheduled or due today.", exact=True)).to_have_count(0)
        assert_plain_habit(page, title)
        expect(check).to_have_text("1/2")
        # A long response must leave the count, buttons and title column in place.
        def controls():
            return page.locator(".today-habits .habit-check").evaluate_all("""buttons => buttons.map(button => {
                const right = button.lastElementChild.getBoundingClientRect();
                return [button.getBoundingClientRect().x, right.x + right.width / 2];
            })""")
        before = controls()
        assert len(before) >= 2 and max(x for _, x in before) - min(x for _, x in before) < 1
        pending = []
        page.route("**/api/lifeos/v1/update", lambda route: pending.append(route), times=1)
        with page.expect_request("**/api/lifeos/v1/update"):
            check.click()
        expect(check).to_have_attribute("aria-busy","true")
        expect(check).to_be_disabled()
        expect(check).to_have_text("2/2")
        expect(check.locator(".ui-spinner")).to_be_visible()
        assert controls() == before and len(pending) == 1
        with page.expect_response("**/api/lifeos/v1/update") as logged:
            pending[0].continue_()
        expect(check).to_have_attribute("aria-busy","false")
        assert controls() == before
        assert logged.value.json()["record"]["data"]["habit"]["reminder"]["time"]=="12:45"
        expect(check).to_have_attribute("aria-pressed","true")
        page.reload()
        expect(check).to_have_attribute("aria-pressed","true")
        page.clock.set_fixed_time("2026-12-02T10:00:00Z")
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(page.locator('.today-page h2[aria-label="Tasks"] time')).to_have_attribute("datetime","2026-12-02")
        expect(check).to_have_text("0/2")
        print("PASS habit create, count, reload and month history", engine.name, flush=True)
        browser.close()
