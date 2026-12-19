"""Shared browser contract for the Week agenda, on desktop and touch."""

from datetime import date
from playwright.sync_api import expect


def week_jump(scope, key):
    day = date.fromisoformat(key)
    weekday = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")[day.weekday()]
    month = ("January", "February", "March", "April", "May", "June", "July", "August",
             "September", "October", "November", "December")[day.month - 1]
    label = f"{weekday[:2]} {day.day}"
    button = scope.locator(".week-strip-current").get_by_role("button", name=label, exact=True)
    full_date = f"{weekday}, {month} {day.day}, {day.year}"
    # After reload, count() returns zero even if the whole agenda is still mounting.
    section = scope.locator(f"#week-day-{key}")
    expect(section).to_be_visible()
    count = section.locator(".week-view-task").count()
    tasks = "1 task" if count == 1 else f"{count} tasks"
    expect(button).to_have_accessible_description(f"Jump to {full_date} · {tasks}")
    return button


def assert_week_agenda(page):
    assert page.locator(".week-view-grid").evaluate("""el => {
        const grid=el.getBoundingClientRect();
        const days=[...el.querySelectorAll(':scope > .week-view-day')];
        const rects=days.map(day=>day.getBoundingClientRect());
        const rows=[...el.querySelectorAll('.week-view-task')];
        return days.length===7 &&
            getComputedStyle(el).gridTemplateColumns.split(' ').length===1 &&
            rects.every((r,i)=>Math.abs(r.left-grid.left)<1 &&
                Math.abs(r.width-grid.width)<1 &&
                (i===0 || r.top>=rects[i-1].bottom-1)) &&
            days.every(day=>getComputedStyle(day).borderTopWidth==='0px') &&
            rows.every(row=>{
                const check=row.querySelector('.week-view-complete');
                const title=row.querySelector('.week-view-title');
                const meta=row.querySelector('.week-view-task-meta');
                if (!check?.matches('.task-row-check') || !title?.matches('.task-row-title') ||
                    !title.querySelector('.task-row-name')) return false;
                const c=check.getBoundingClientRect(), t=title.getBoundingClientRect();
                return Math.abs(c.top-t.top)<1 && c.left<t.left &&
                    (!meta || Math.abs(meta.getBoundingClientRect().left-t.left)<1);
            }) &&
            el.scrollWidth<=el.clientWidth+1;
    }"""), "Week must be a flat, aligned, seven-day agenda"


def toggle_unscheduled(page):
    header = page.locator(".header")
    native = header.get_by_role("combobox", name="Page options", exact=True)
    if native.count():
        native.select_option(label="Unscheduled")
    else:
        header.get_by_role("button", name="Page options", exact=True).click()
        menu = page.get_by_role("group", name="Page options", exact=True)
        menu.get_by_role("button", name="Unscheduled", exact=True).click()
