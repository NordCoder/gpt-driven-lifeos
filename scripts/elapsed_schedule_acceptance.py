"""Check elapsed schedule presentation with an isolated, controlled browser clock."""
from datetime import datetime, timezone
import re
import uuid
from playwright.sync_api import expect


def verify_elapsed_schedule(page, core, url, mobile=False):
    prefix = "Elapsed schedule " + uuid.uuid4().hex[:8]
    records = []

    def create(kind, suffix, data, **scope):
        record = core("create", {
            "kind": kind, "title": prefix + " " + suffix, "data": data,
            "mutation_key": uuid.uuid4().hex, **scope,
        })["record"]
        records.append(record)
        return record

    project = create("Project", "project", {})
    past = create("Task", "past", {
        "scheduled_at": "2026-12-07T09:00:00.000Z", "scheduled_has_time": True,
        "due_date": "2026-12-07",
    }, project_id=project["id"])
    future = create("Task", "future", {
        "scheduled_at": "2026-12-07T12:05:00.000Z", "scheduled_has_time": True,
    }, project_id=project["id"])
    midnight = create("Task", "midnight", {
        "scheduled_at": "2026-12-07T00:00:00.000Z", "scheduled_has_time": True,
    }, project_id=project["id"])
    all_day = create("Task", "all day", {
        "scheduled_at": "2026-12-07T00:00:00.000Z", "scheduled_has_time": False,
    }, project_id=project["id"])
    # The clock is context-wide in Playwright. Isolate it from other acceptance.
    context = page.context.browser.new_context(
        viewport=page.viewport_size, is_mobile=mobile, has_touch=mobile, timezone_id="UTC",
        user_agent=page.evaluate("navigator.userAgent"), storage_state=page.context.storage_state(),
    )
    try:
        check = context.new_page()
        check.clock.install(time=datetime(2026, 12, 7, 12, tzinfo=timezone.utc))
        errors = []
        check.on("pageerror", lambda error: errors.append(str(error)))
        def row(record):
            return check.locator('.task-row[data-task-id="' + record["id"] + '"]')
        def schedule(target):
            return target.locator('time[aria-label^="Scheduled:"]')
        def tone(target, name, label):
            expect(target).to_have_class(re.compile(r"\btone-" + name + r"\b"))
            expect(target).to_have_text(label)
        def assert_day_order(selector):
            expected = [midnight["id"], past["id"], future["id"], all_day["id"]]
            rows = check.locator(selector).evaluate_all("""(items, ids) => items.map(
                el => el.dataset.taskId).filter(id => ids.includes(id))""", expected)
            assert rows == expected, (selector, rows)
        def visit(route):
            check.evaluate("route=>location.hash=route", "#" + route)
        def activate(locator):
            locator.tap() if mobile else locator.click()

        check.goto(url + "/lifeos#project:" + project["id"])
        tone(schedule(row(past)), "overdue", "Today · 09:00")
        tone(row(past).locator('time[aria-label^="Deadline:"]'), "today", "Today")
        tone(schedule(row(future)), "today", "Today · 12:05")
        tone(schedule(row(midnight)), "overdue", "Today · 00:00")
        tone(schedule(row(all_day)), "today", "Today")

        # Stay on the same screen: no mutation, navigation or manual refresh.
        check.clock.fast_forward(6 * 60_000)
        tone(schedule(row(future)), "overdue", "Today · 12:05")
        tone(schedule(row(all_day)), "today", "Today")

        visit("home")
        expect(check.locator(".overview-greeting")).to_be_visible()
        assert_day_order(".overview-tasks .task-row")
        tone(schedule(row(past)), "overdue", "Today · 09:00")
        tone(schedule(row(all_day)), "today", "All day")
        tone(row(past).locator('time[aria-label^="Deadline:"]'), "today", "Today")

        visit("today")
        expect(check.locator(".today-page")).to_be_visible()
        tone(schedule(row(all_day)), "today", "All day")
        tone(row(past).locator('time[aria-label^="Deadline:"]'), "today", "Today")
        tone(schedule(row(past)), "overdue", "Today · 09:00")
        tone(schedule(row(future)), "overdue", "Today · 12:05")
        expect(row(past)).to_have_count(1)
        assert_day_order(".today-page .task-row")
        expect(check.locator('.today-overdue [data-task-id="' + past["id"] + '"]')).to_have_count(0)
        activate(row(past).get_by_role("button", name=past["title"], exact=True))
        dialog = check.get_by_role("dialog", name="Edit task", exact=True)
        scheduled = dialog.get_by_role("button", name="Scheduled", exact=True)
        expect(scheduled).to_have_class(re.compile(r"\btone-overdue\b"))
        expect(scheduled).to_contain_text("Today · 09:00")
        activate(dialog.get_by_role("button", name="Close task", exact=True))
        expect(dialog).to_have_count(0)

        visit("week")
        week_row = check.locator('#week-day-2026-12-07 .week-view-task[data-task-id="' + past["id"] + '"]')
        tone(schedule(week_row), "overdue", "Today · 09:00")
        assert_day_order("#week-day-2026-12-07 .week-view-task")
        week_all_day = check.locator(
            '#week-day-2026-12-07 .week-view-task[data-task-id="' + all_day["id"] + '"]'
        )
        expect(week_all_day).to_be_visible()
        expect(schedule(week_all_day)).to_have_count(0)

        visit("calendar")
        activate(check.get_by_role("group", name="Calendar view").get_by_role("button", name="Scheduled", exact=True))
        agenda = check.locator(".calendar-agenda")
        elapsed = agenda.locator(".calendar-entry").filter(has_text=past["title"]).locator("small")
        expect(elapsed).to_have_class(re.compile(r"\btone-overdue\b"))
        expect(elapsed).to_have_text("09:00")
        assert not errors, errors
        for record in records:
            assert core("get", {"id": record["id"]})["record"] == record
        print("PASS elapsed scheduled time, live clock, independent deadline and shared task views", flush=True)
    finally:
        context.close()
        for record in reversed(records):
            current = core("get", {"id": record["id"]})["record"]
            core("archive", {"id": record["id"], "expected_revision": current["revision"],
                             "mutation_key": uuid.uuid4().hex})
