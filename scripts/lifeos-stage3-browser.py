"""Independent UX24 planning acceptance: synthetic Core + actual React controls."""
from datetime import date, timedelta
from pathlib import Path
import os
import sys
from week_agenda_acceptance import toggle_unscheduled, week_jump
import uuid
from playwright.sync_api import sync_playwright, expect
from task_touch_gesture import TaskTouch, long_press_drag, point

def assert_month_swipe(page, calendar):
    grid = calendar.locator(".month-scroll")
    title = calendar.locator(".planning-title")
    initial = title.inner_text()
    current = grid.locator(".month-slide-current")
    finger = TaskTouch(page, current.locator(".calendar-day-select").nth(17))
    try:
        x, y = finger.x, finger.y
        before = current.bounding_box()
        finger.start()
        finger.move(x - 11, y, steps=1)
        expect(grid).to_have_attribute("data-month-slide", "dragging")
        finger.move(x - 11, y - 95)
        finger.move(x - 106, y - 95)
        page.wait_for_timeout(145)  # Let the velocity history expire before releasing.
        expect(title).to_have_text(initial)
        expect(grid.locator(".month-slide-preview[aria-hidden=true][inert]")).to_have_count(2)
        expect(grid.locator(".month-slide-preview button, .month-slide-preview [data-calendar-day]")).to_have_count(0)
        after = current.bounding_box()
        assert abs(before["x"] - after["x"] - 106) < 2 and abs(before["y"] - after["y"]) < 2
        finger.end()
    finally:
        finger.close()
    expect(title).not_to_have_text(initial)
    expect(grid.locator(".month-slide-preview")).to_have_count(0)
    expect(current.locator(".calendar-day-select[aria-pressed=true] time")).to_have_text("1")
    calendar.get_by_role("button", name="This month", exact=True).tap()
    expect(title).to_have_text(initial)
    expect(current.locator(".month-day.current button")).to_have_attribute("aria-pressed", "true")
    print("PASS Calendar month swipe stays locked through vertical drift and a pause", flush=True)


url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    for touch in (False, True):
        device = "touch" if touch else "desktop"
        context = browser.new_context(
            viewport={"width":390,"height":844} if touch else {"width":1360,"height":900},
            is_mobile=touch, has_touch=touch, timezone_id="UTC",
        )
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        def activate(locator):
            locator.tap() if touch else locator.click()
        def visit(route, selector):
            page.goto(url + "/lifeos#" + route)
            expect(page.locator(selector)).to_be_visible()
        def core(op, args):
            payload = page.evaluate("""async ({op,args}) => {
                const response = await fetch('/api/lifeos/v1/' + op, {
                  method:'POST', credentials:'same-origin',
                  headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
                  body:JSON.stringify(args)
                });
                return response.json();
            }""", {"op":op,"args":args})
            assert payload["status"] == "ok", payload
            return payload
        created = []
        prefix = "UX24 planning " + device
        def create(kind, suffix, data, **scope):
            row = core("create",{"kind":kind,"title":prefix+" "+suffix,"data":data,
                                 "mutation_key":uuid.uuid4().hex,**scope})["record"]
            created.append(row["id"])
            return row
        def read(row):
            return core("get",{"id":row["id"]})["record"]
        try:
            visit("today",".today-page")
            if touch:
                event_add=page.get_by_role("button",name="Add event",exact=True)
                task_add=page.get_by_role("button",name="Quick add task",exact=True)
                original=page.viewport_size
                for size in ({"width":320,"height":568},original):
                    page.set_viewport_size(size)
                    expect(event_add).to_be_visible()
                    expect(task_add).to_be_visible()
                    event_box,task_box=event_add.bounding_box(),task_add.bounding_box()
                    # The floating button must leave the entire action tappable at any scroll offset.
                    assert event_box["x"]+event_box["width"] <= task_box["x"], (event_box,task_box)
                print("PASS Today event action stays clear of floating task button",flush=True)
            today = date.fromisoformat(page.evaluate("new Date().toISOString().slice(0,10)"))
            day = today.isoformat()
            yesterday = (today-timedelta(days=1)).isoformat()
            tomorrow = (today+timedelta(days=1)).isoformat()
            monday = today-timedelta(days=today.weekday())
            target = (today+timedelta(days=1) if today.weekday()!=6 else today-timedelta(days=1)).isoformat()
            project = create("Project","project",{})
            both = create("Task","both",{"due_date":day,"scheduled_at":day+"T09:15:00.000Z",
                           "scheduled_has_time":True,"labels":"planning, test"},project_id=project["id"])
            due = create("Task","deadline only",{"due_date":day})
            planned = create("Task","planned only",{"scheduled_at":day+"T12:00:00.000Z"})
            late = create("Task","overdue",{"due_date":yesterday})
            missed = create("Task","missed schedule",{"scheduled_at":yesterday+"T12:00:00.000Z"})
            event = create("Event","spanning event",{"start":yesterday+"T22:00:00.000Z","end":tomorrow+"T00:00:00.000Z"})
            page.reload()
            today_view = page.locator(".today-page")
            for row in (both,due,planned):
                expect(today_view.locator('.task-row[data-task-id="'+row["id"]+'"]')).to_have_count(1)
            expect(today_view.locator('.today-overdue .task-row[data-task-id="'+late["id"]+'"]')).to_be_visible()
            expect(today_view.locator('.today-overdue .task-row[data-task-id="'+missed["id"]+'"]')).to_be_visible()
            expect(today_view.locator('.task-row[data-task-id="'+missed["id"]+'"]')).to_have_count(1)
            overdue_toggle=today_view.locator(".today-overdue h2 button")
            overdue_rows=today_view.locator(".today-overdue .animated-disclosure")
            expect(overdue_rows).to_have_attribute("id",overdue_toggle.get_attribute("aria-controls"))
            activate(overdue_toggle)
            expect(overdue_toggle).to_have_attribute("aria-expanded","false")
            expect(overdue_rows).to_have_attribute("inert","")
            expect(overdue_rows).to_be_hidden()
            activate(overdue_toggle)
            expect(overdue_toggle).to_have_attribute("aria-expanded","true")
            expect(overdue_rows).not_to_have_attribute("inert","")
            expect(overdue_rows).to_be_visible()
            # Check the resolved theme color (including the icon), not only the class.
            def theme_color(locator, token):
                return locator.evaluate("""(el, token) => {
                    const probe=document.createElement('span');
                    probe.style.color='var('+token+')';
                    el.appendChild(probe);
                    const color=getComputedStyle(probe).color;
                    probe.remove();
                    return color;
                }""", token)
            for record, label in ((late, "Deadline"), (missed, "Scheduled")):
                task_row=today_view.locator('.task-row[data-task-id="'+record["id"]+'"]')
                stamp=task_row.locator("time.tone-overdue")
                expect(stamp).to_have_count(1)
                red=theme_color(stamp, "--color-date-overdue")
                expect(stamp).to_have_css("color", red)
                expect(stamp.locator("svg")).to_have_css("color", red)
                activate(task_row.get_by_role("button",name=record["title"],exact=True))
                inspector=page.locator(".mobile-task-view")
                expect(inspector).to_be_visible()
                prop=inspector.get_by_role("button",name=label,exact=True)
                expect(prop).to_have_css("color", red)
                expect(prop.locator("span")).to_have_css("color", red)
                activate(inspector.get_by_role("button",name="Close task",exact=True))
                expect(inspector).to_have_count(0)
                assert read(record)==record
            for record in (due, planned):
                stamp=today_view.locator('.task-row[data-task-id="'+record["id"]+'"] time')
                expect(stamp).to_have_css("color", theme_color(stamp, "--color-date-today"))
            print("PASS UX24 III overdue date colors and unchanged records",device,flush=True)
            expect(today_view.get_by_role("button",name=event["title"],exact=False)).to_contain_text("Continues")
            print("PASS UX24 III TODAY-001..006 date semantics and spanning event",device,flush=True)

            visit("calendar",".calendar-view")
            calendar = page.locator(".calendar-view")
            agenda = calendar.locator(".calendar-agenda")
            if touch:
                assert_month_swipe(page, calendar)
            else:
                dates = calendar.locator(".calendar-day-select")
                assert dates.evaluate_all("buttons => buttons.filter(b => b.tabIndex === 0).length") == 1
                current = calendar.locator(".month-day.current .calendar-day-select")
                assert calendar.evaluate("""root => {
                    const grid = root.querySelector(".month-grid").getBoundingClientRect();
                    const agenda = root.querySelector(".calendar-agenda").getBoundingClientRect();
                    return grid.right <= agenda.left && grid.top === agenda.top;
                }"""), "Side-by-side month and agenda on a laptop"
                empty = calendar.locator(".month-day:not(.current,.outside):not(:has(.calendar-entry))").first
                empty.click(position={"x": 20, "y": 45})
                expect(empty.locator(".calendar-day-select")).to_have_attribute("aria-pressed", "true")
                current.click()
                current.focus()
                for key, offset in [("ArrowRight", 1), ("ArrowDown", 8), ("ArrowLeft", 7), ("ArrowUp", 0)]:
                    page.keyboard.press(key)
                    label = (today + timedelta(days=offset)).isoformat()
                    selected = calendar.locator(f'.month-day[data-calendar-day="{label}"] .calendar-day-select')
                    expect(selected).to_be_focused()
                    expect(selected).to_have_attribute("aria-pressed", "true")
                print("PASS Calendar arrows select dates, one tab stop per grid", flush=True)
            expect(agenda.get_by_title("Event: "+event["title"],exact=True)).to_contain_text("Continues")
            activate(calendar.get_by_role("button",name="Deadlines",exact=True))
            activate(calendar.get_by_role("button",name="Scheduled",exact=True))
            expect(agenda.get_by_title("Deadline: "+both["title"],exact=True)).to_be_visible()
            expect(agenda.get_by_title("Scheduled: "+both["title"],exact=True)).to_be_visible()
            if not touch:
                more = calendar.locator(".month-day.current .calendar-more")
                more.press("Enter")
                hidden = agenda.locator(".calendar-entry").nth(3)
                expect(hidden).to_be_focused()
                expect(hidden).to_be_in_viewport(ratio=0.98)
                page.keyboard.press("Escape")
                expect(more).to_be_focused()
                expect(more).to_be_in_viewport(ratio=0.98)
                print("PASS Calendar reveals hidden entries and returns to the month", flush=True)
            periods = calendar.get_by_role("group",name="Calendar period")
            month_mode = periods.get_by_role("button", name="Month", exact=True)
            day_mode = periods.get_by_role("button", name="Day", exact=True)
            page.emulate_media(forced_colors="active")
            try:
                # The OS replaces backgrounds, including the moving selection pill.
                expect(month_mode).to_have_css("outline-style", "solid")
                selected_time = calendar.locator(".calendar-day-select[aria-pressed=true] time")
                expect(selected_time).to_have_css("outline-style", "solid")
                if touch:
                    expect(page.locator(".mobile-nav button.active")).to_have_css("outline-style", "solid")
            finally:
                page.emulate_media(forced_colors="none")
            if touch:
                for cancel in (True, False):
                    finger = TaskTouch(page, month_mode)
                    try:
                        finger.start()
                        x, y = point(day_mode)
                        finger.move(x, y)
                        expect(periods).to_have_attribute("data-preview", "2")
                        expect(month_mode).to_have_attribute("aria-pressed", "true")
                        if cancel:
                            finger.move(x, y + 80)
                        finger.end()
                    finally:
                        finger.close()
                    expect(month_mode if cancel else day_mode).to_have_attribute("aria-pressed", "true")
                month_mode.tap()
            else:
                month_mode.press("ArrowLeft")
                expect(day_mode).to_be_focused()
                expect(day_mode).to_have_attribute("aria-pressed", "true")
                page.keyboard.press("Home")
                expect(month_mode).to_be_focused()
                expect(month_mode).to_have_attribute("aria-pressed", "true")
            for mode in ("Week","Day","Month"):
                activate(periods.get_by_role("button",name=mode,exact=True))
                expect(agenda.get_by_title("Scheduled: "+both["title"],exact=True)).to_be_visible()
            activate(agenda.get_by_role("button",name="Move scheduled task "+both["title"],exact=True))
            form = agenda.get_by_role("form",name="Move scheduled task "+both["title"],exact=True)
            form.get_by_label("Destination day",exact=True).fill(target)
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==both["id"]) as moved:
                activate(form.get_by_role("button",name="Move task",exact=True))
            assert moved.value.json()["status"]=="ok"
            expect(agenda.get_by_title("Scheduled: "+both["title"],exact=True)).to_have_count(0)
            expect(agenda.get_by_title("Deadline: "+both["title"],exact=True)).to_be_visible()
            changed = read(both)
            assert changed["data"]["scheduled_at"]==target+"T09:15:00.000Z"
            assert changed["data"]["due_date"]==day and changed["data"]["labels"]==both["data"]["labels"]
            assert changed["data"]["scheduled_has_time"] is True and changed["project_id"]==both["project_id"]
            assert changed["revision"]==both["revision"]+1
            activate(calendar.locator('.month-day[data-calendar-day="'+target+'"] .calendar-day-select'))
            expect(agenda.get_by_title("Scheduled: "+both["title"],exact=True)).to_be_visible()
            page.reload()
            activate(calendar.get_by_role("button",name="Scheduled",exact=True))
            activate(calendar.locator('.month-day[data-calendar-day="'+target+'"] .calendar-day-select'))
            expect(agenda.get_by_title("Scheduled: "+both["title"],exact=True)).to_be_visible()
            assert read(both)==changed
            print("PASS UX24 III CAL-001/003/008/014 accessible move and persistence",device,flush=True)

            # A midnight end never creates an extra event on the following day.
            activate(calendar.locator('.month-day[data-calendar-day="'+tomorrow+'"] .calendar-day-select'))
            expect(agenda.get_by_title("Event: "+event["title"],exact=True)).to_have_count(0)
            activate(calendar.locator('.month-day[data-calendar-day="'+day+'"] .calendar-day-select'))
            expect(agenda.get_by_title("Event: "+event["title"],exact=True)).to_be_visible()
            print("PASS UX24 III CAL-011 spanning and exclusive midnight",device,flush=True)

            visit("week",".week-view")
            week = page.locator(".week-view")
            expect(week.locator(".week-view-day")).to_have_count(7)
            if touch:
                expect(week.get_by_role("group",name="Week layout")).to_have_count(0)
                from week_swipe_acceptance import assert_week_swipe, assert_week_touch_lock
                assert_week_swipe(page)
                activate(week_jump(week, target))
            card = week.locator('.week-view-task[data-task-id="'+both["id"]+'"]')
            expect(card).to_be_visible()
            if touch:
                expect(card.get_by_role("button",name="Move "+both["title"],exact=True)).not_to_be_visible()
                activate(card.get_by_role("button",name=both["title"],exact=True))
                inspector=page.locator(".mobile-task-view")
                activate(inspector.get_by_role("button",name="Task actions",exact=True))
                dialog=inspector.get_by_role("group",name="Task actions",exact=True)
            else:
                activate(card.get_by_role("button",name="Move "+both["title"],exact=True))
                dialog=page.get_by_role("dialog",name="Move "+both["title"],exact=True)
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==both["id"]) as moved:
                activate(dialog.get_by_role("button",name="Unscheduled",exact=True))
            assert moved.value.json()["status"]=="ok"
            if touch:
                expect(page.locator(".mobile-task-view")).to_have_count(0)
                toggle_unscheduled(page)
                pool=page.get_by_role("dialog",name="Unscheduled tasks",exact=True)
            else:
                pool=week.get_by_role("complementary",name="Unscheduled tasks")
                expect(pool).to_have_count(0)
                toggle_unscheduled(page)
            expect(pool.locator('.week-view-task[data-task-id="'+both["id"]+'"]')).to_be_visible()
            unscheduled=read(both)
            assert unscheduled["data"]["scheduled_at"] is None and unscheduled["data"]["due_date"]==day
            expect(pool.get_by_label("Unscheduled project",exact=True)).to_be_visible()
            pool.get_by_label("Unscheduled project",exact=True).select_option(project["id"])
            pool.get_by_label("Search unscheduled tasks",exact=True).fill(both["title"])
            expect(pool.locator('.week-view-task[data-task-id="'+both["id"]+'"]')).to_be_visible()
            card=pool.locator('.week-view-task[data-task-id="'+both["id"]+'"]')
            if touch:
                activate(card.get_by_role("button",name=both["title"],exact=True))
                activate(inspector.get_by_role("button",name="Task actions",exact=True))
                dialog=inspector.get_by_role("group",name="Task actions",exact=True)
            else:
                activate(card.get_by_role("button",name="Move "+both["title"],exact=True))
                dialog=page.get_by_role("dialog",name="Move "+both["title"],exact=True)
            label=page.evaluate("d => new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long'})",day)
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==both["id"]) as moved:
                activate(dialog.get_by_role("button",name=label,exact=True))
            assert moved.value.json()["status"]=="ok"
            if touch:
                activate(week_jump(week, day))
            expect(week.locator('#week-day-'+day+' .week-view-task[data-task-id="'+both["id"]+'"]')).to_be_visible()
            restored=read(both)
            assert restored["data"]["scheduled_at"][:10]==day and restored["data"]["due_date"]==day
            assert restored["project_id"]==both["project_id"]
            print("PASS UX24 III WEEK-004/005/006/009 unschedule, group, move back",device,flush=True)

            # Direct date creation from all seven day sections, without inherited deadlines.
            expect(week.locator(".week-view-day:visible")).to_have_count(7)
            for index in range(7):
                key=(monday+timedelta(days=index)).isoformat()
                lane=week.locator("#week-day-"+key)
                if touch:
                    date_button = week_jump(week, key)
                    activate(date_button)
                    expect(date_button).to_have_attribute("aria-pressed","true")
                    expect(week.locator('.week-day-jump [aria-pressed="true"]')).to_have_count(1)
                    assert lane.evaluate("""day => {
                        const strip=document.querySelector('.week-day-jump').getBoundingClientRect()
                        const heading=day.getBoundingClientRect()
                        return strip.top >= document.querySelector('.week-header').getBoundingClientRect().bottom-1
                            && heading.top >= strip.bottom-1 && heading.top < innerHeight;
                    }"""), "Selected day must stay below the visible strip"
                activate(lane.get_by_role("button",name="Add task on "+key,exact=True))
                quick=page.get_by_role("dialog",name="Create task",exact=True) if touch else lane.get_by_role("form",name="Quick add task",exact=True)
                name=prefix+" day "+str(index)
                quick.get_by_role("textbox",name="Task name",exact=True).fill(name)
                with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/create") and r.request.post_data_json.get("title")==name) as response:
                    activate(quick.get_by_role("button",name="Add task",exact=True))
                expect(quick).to_have_count(0)
                row=response.value.json()["record"]
                created.append(row["id"])
                assert row["data"]["scheduled_at"][:10]==key
                assert not row["data"].get("due_date") and row["data"].get("scheduled_has_time") is not True
                expect(lane.get_by_role("button",name=name,exact=True)).to_be_visible()
            if touch:
                saturday=(monday+timedelta(days=5)).isoformat()
                sunday=(monday+timedelta(days=6)).isoformat()
                activate(week_jump(week, saturday))
                source=week.locator("#week-day-"+saturday).get_by_role("button",name=prefix+" day 5",exact=True)
                target=week.locator("#week-day-"+sunday+" .week-view-day-label")
                expect(source).to_be_visible()
                expect(week.locator(".week-view-drag")).to_have_count(0)
                source.scroll_into_view_if_needed()
                assert_week_touch_lock(page,source)
                activate(week_jump(week, saturday))
                source.scroll_into_view_if_needed()
                target.scroll_into_view_if_needed()
                with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==created[-2]) as drag_receipt:
                    long_press_drag(page,source,target,page.locator(".week-drag-overlay"))
                assert drag_receipt.value.json()["status"]=="ok"
                expect(week.locator("#week-day-"+sunday).get_by_role("button",name=prefix+" day 5",exact=True)).to_be_visible()
                expect(page.locator(".mobile-task-view")).to_have_count(0)
                assert read({"id":created[-2]})["data"]["scheduled_at"][:10]==sunday
                print("PASS UX24 III native Week long-press date move",flush=True)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            print("PASS UX24 III WEEK-002/010 all seven dates and contained scroll",device,flush=True)
            assert not errors,errors
            page.screenshot(path=str(output/("ux24-stage3-"+device+".png")))
        except Exception:
            page.screenshot(path=str(output/("ux24-stage3-"+device+"-failure.png")))
            raise
        finally:
            # Use a new snapshot so the second device never sees this device's fixtures.
            for record_id in reversed(created):
                row=core("get",{"id":record_id})["record"]
                if not row.get("archived_at"):
                    core("archive",{"id":record_id,"expected_revision":row["revision"],"mutation_key":uuid.uuid4().hex})
            context.close()
    browser.close()
