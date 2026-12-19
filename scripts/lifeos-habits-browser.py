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
        page = browser.new_page(viewport={"width": width, "height": 812}, has_touch=width < 760)
        page.set_default_timeout(6000)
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
        for value in (1, 2):
            with page.expect_response("**/api/lifeos/v1/update") as result:
                check.click()
            assert result.value.ok
            expect(check).to_have_attribute("aria-pressed", "true" if value == 2 else "false")
        page.reload()
        expect(check).to_have_attribute("aria-pressed", "true")
        page.get_by_role("button", name="Month", exact=True).click()
        expect(page.get_by_role("button", name="Week", exact=True).last).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        page.get_by_role("button", name="Decrease " + title).click()
        expect(check).to_have_text("1/2")
        page.get_by_role("button", name="Previous period").click()
        expect(check).to_have_count(0)
        page.get_by_role("button", name="Return to today").click()
        expect(check).to_have_text("1/2")
        page.goto(sys.argv[1] + "/lifeos#today")
        expect(page.locator(".today-habits")).to_contain_text(title)
        assert_plain_habit(page, title)
        expect(check).to_have_text("1/2")
        with page.expect_response("**/api/lifeos/v1/update") as logged:
            check.click()
        assert logged.value.json()["record"]["data"]["habit"]["reminder"]["time"]=="12:45"
        expect(check).to_have_attribute("aria-pressed","true")
        page.reload()
        expect(check).to_have_attribute("aria-pressed","true")
        print("PASS habit create, count, reload and month history", engine.name, flush=True)
        browser.close()
