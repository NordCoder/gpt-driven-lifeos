"""Desktop task interaction acceptance with real UI and synthetic Core."""
from pathlib import Path
import os
import sys
import uuid
from playwright.sync_api import sync_playwright, expect
from project_tree_acceptance import verify_project_tree
from appearance_acceptance import verify_appearance
from project_editor_acceptance import verify_project_editor
from calendar_dot_acceptance import assert_calendar_dot
from elapsed_schedule_acceptance import verify_elapsed_schedule
from task_title_caret_acceptance import verify_title_caret

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    context = browser.new_context(viewport={"width":1280,"height":800}, timezone_id="UTC")
    page = context.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url + "/lifeos#tasks")

    def core(op, args):
        result = page.evaluate("""async ({op,args})=>{
            const response=await fetch('/api/lifeos/v1/'+op,{method:'POST',credentials:'same-origin',
                headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},body:JSON.stringify(args)});
            return response.json();
        }""", {"op":op,"args":args})
        assert result["status"]=="ok",result
        return result

    prefix="Desktop UX "+uuid.uuid4().hex[:6]
    def create(kind, suffix, data, **scope):
        return core("create",{"kind":kind,"title":prefix+" "+suffix,"data":data,
                              "mutation_key":uuid.uuid4().hex,**scope})["record"]
    def read(record):
        return core("get",{"id":record["id"]})["record"]
    def by_title(title):
        rows=core("list",{"kind":"Task","query":title,"full":True,"limit":50})["items"]
        return next(row for row in rows if row["title"]==title)
    def row(record):
        return page.locator('.task-row[data-task-id="'+record["id"]+'"]')
    def detail():
        return page.locator(".desktop-task-view")
    def field(name):
        return detail().locator('.desktop-task-field[data-desktop-field="'+name+'"]')
    def check_width():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

    try:
        verify_project_editor(page,core,url)
        verify_appearance(page,core,url)
        verify_project_tree(page,core,url)
        verify_elapsed_schedule(page,core,url)
        project=create("Project","project",{})
        section=create("Section","section",{"scope_type":"project","scope_id":project["id"],"position":1000})
        parent=create("Task","parent",{
            "description":"Preserve description","priority":"high","labels":"alpha",
            "status":"doing","due_date":"2027-01-03","section_id":section["id"],"position":1024,
            "scheduled_at":"2027-01-02T09:30:00.000Z","scheduled_has_time":True,
        },project_id=project["id"])
        sibling=create("Task","sibling",{"section_id":section["id"],"position":2048},project_id=project["id"])
        child=create("Task","existing child",{"parent_id":parent["id"],"section_id":section["id"]},project_id=project["id"])
        page.goto(url+"/lifeos#project:"+project["id"])
        expect(page.locator(".project-view")).to_be_visible()

        # Projects share the same menu as Inbox, with isolated display settings.
        other_project=create("Project","independent project",{"progress":40,"description":"Keep description"})
        snapshot=[read(parent),read(sibling),read(child)]
        def project_option(group, value):
            trigger=page.get_by_role("button",name="Project options",exact=True)
            trigger.click()
            menu=page.get_by_role("group",name="Project options",exact=True)
            menu.get_by_role("button",name=group,exact=True).click()
            page.get_by_role("group",name=group,exact=True).get_by_role("button",name=value,exact=True).click()
            expect(trigger).to_be_focused()
        expect(page.locator(".project-view .project-metrics, .project-view .task-list-filter")).to_have_count(0)
        project_option("Sorting","Title")
        expect(page.locator(".project-view .task-order-handle")).to_have_count(0)
        project_option("Filter by status","doing")
        expect(row(parent)).to_be_visible()
        expect(row(sibling)).to_have_count(0)
        expect(page.locator(".project-header")).to_have_class(__import__("re").compile("has-task-status-filter"))
        page.evaluate("id=>location.hash='#project:'+id",other_project["id"])
        expect(page.locator(".header h1")).to_have_text(other_project["title"])
        expect(page.locator(".project-view .space-description")).to_have_text("Keep description")
        trigger=page.get_by_role("button",name="Project options",exact=True)
        trigger.click()
        page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name="Sorting",exact=True).click()
        expect(page.get_by_role("group",name="Sorting",exact=True).get_by_role("button",name="Manual order",exact=True)).to_have_attribute("aria-pressed","true")
        page.keyboard.press("Escape")
        page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name="Edit project",exact=True).click()
        editor=page.get_by_role("dialog",name="Edit projects",exact=True)
        expect(editor).to_be_visible()
        expect(editor.get_by_label("Title",exact=True)).to_have_value(other_project["title"])
        editor.get_by_role("button",name="Cancel",exact=True).click()
        page.evaluate("id=>location.hash='#project:'+id",project["id"])
        expect(row(parent)).to_be_visible()
        expect(row(sibling)).to_have_count(0)
        project_option("Filter by status","All statuses")
        expect(row(sibling)).to_be_visible()
        project_option("Sorting","Manual order")
        expect(page.locator(".project-view .task-order-handle").first).to_be_visible()
        assert [read(parent),read(sibling),read(child)]==snapshot
        assert read(other_project)==other_project
        core("archive",{"id":other_project["id"],"expected_revision":other_project["revision"],"mutation_key":uuid.uuid4().hex})
        print("PASS DESKTOP project menu, isolated filters, description and unchanged records",flush=True)

        # Inbox display preferences: no toolbar; nested menu, keyboard and exact rank preservation.
        first=create("Task","menu Z",{"position":1000,"priority":"low"})
        second=create("Task","menu A",{"position":2000,"priority":"urgent"})
        keyboard_task = create("Task","keyboard undo",{"status":"todo"})
        snapshot=[read(first),read(second)]
        page.goto(url+"/lifeos#inbox")
        expect(row(first)).to_be_visible()
        expect(page.locator(".inbox-unified .task-list-filter")).to_have_count(0)
        trigger=page.get_by_role("button",name="Inbox options",exact=True)
        trigger.click()
        panel=page.get_by_role("group",name="Inbox options",exact=True)
        expect(panel.get_by_role("button",name="Sorting",exact=True)).to_be_focused()
        page.keyboard.press("ArrowRight")
        sorting=page.get_by_role("group",name="Sorting",exact=True)
        expect(sorting.get_by_role("button",name="Manual order",exact=True)).to_have_attribute("aria-pressed","true")
        page.screenshot(path=str(output/"inbox-sorting-desktop.png"))
        page.keyboard.press("Escape")
        expect(panel.get_by_role("button",name="Sorting",exact=True)).to_be_focused()
        page.keyboard.press("ArrowRight")
        sorting.get_by_role("button",name="Title",exact=True).click()
        expect(trigger).to_be_focused()
        expect(sorting).to_have_count(0)
        def inbox_ids():
            return page.locator(".inbox-unified .task-row[data-task-id]").evaluate_all("nodes=>nodes.map(n=>n.dataset.taskId)")
        assert inbox_ids().index(second["id"]) < inbox_ids().index(first["id"])
        trigger.click()
        panel.get_by_role("button",name="Sorting",exact=True).click()
        expect(sorting.get_by_role("button",name="Title",exact=True)).to_have_attribute("aria-pressed","true")
        sorting.get_by_role("button",name="Manual order",exact=True).click()
        assert inbox_ids().index(first["id"]) < inbox_ids().index(second["id"])
        assert [read(first),read(second)]==snapshot
        trigger.click()
        page.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        expect(panel).to_have_count(0)
        titles = page.locator("main button.task-row-title:visible:enabled:not([inert] *)")
        titles.first.focus()
        page.keyboard.press("ArrowDown")
        expect(titles.nth(1)).to_be_focused()
        page.keyboard.press("End")
        expect(titles.last).to_be_focused()
        page.keyboard.press("Home")
        expect(titles.first).to_be_focused()
        named_task = row(keyboard_task).get_by_role("button",name=keyboard_task["title"],exact=True)
        complete = row(keyboard_task).get_by_role("button",name="Complete " + keyboard_task["title"],exact=True)
        named_task.focus()
        page.keyboard.press("Control+e")
        edit = page.get_by_role("form",name="Edit task inline",exact=True)
        expect(edit.get_by_role("textbox",name="Task name",exact=True)).to_be_focused()
        page.keyboard.press("Escape")
        expect(edit).to_have_count(0)
        expect(named_task).to_be_focused()
        page.keyboard.press("ArrowLeft")
        expect(complete).to_be_focused()
        page.keyboard.press("ArrowRight")
        expect(named_task).to_be_focused()
        page.keyboard.press("ArrowLeft")
        # Observe the optimistic frame without racing the 180 ms exit.
        feedback = complete.evaluate_handle("""button => {
            const frame = {};
            const observer = new MutationObserver(() => {
                if (button.getAttribute('aria-busy') !== 'true') return;
                const mark = button.querySelector('.task-row-circle svg');
                frame.checked = !!mark && getComputedStyle(mark).opacity === '1';
                frame.blocked = button.disabled;
                observer.disconnect();
            });
            observer.observe(button, { attributes: true });
            return frame;
        }""")
        page.keyboard.press("Space")
        undo = page.get_by_title("Undo completion of " + keyboard_task["title"], exact=True)
        expect(undo).to_be_visible()
        assert feedback.json_value() == {"checked": True, "blocked": True}
        feedback.dispose()
        expect(page.locator("main .task-row-check:focus:enabled")).to_have_count(1)
        trigger.click()
        expect(panel).to_be_visible()
        page.keyboard.press("Control+z")
        page.keyboard.press("Escape")
        expect(undo).to_be_visible()
        with page.expect_response(lambda r:r.url.endswith("/restore_tree") and
                                  r.request.post_data_json.get("id")==keyboard_task["id"]) as restored:
            page.keyboard.press("Control+z")
        assert restored.value.json()["status"] == "ok"
        expect(complete).to_be_visible()
        restored_task = read(keyboard_task)
        assert restored_task["data"]["status"] == "todo"
        print("PASS DESKTOP Ctrl+Z respects the active menu and restores only the confirmed task", flush=True)
        for task in [*snapshot, restored_task]:
            core("archive",{"id":task["id"],"expected_revision":task["revision"],"mutation_key":uuid.uuid4().hex})
        page.goto(url+"/lifeos#project:"+project["id"])
        expect(page.locator(".project-view")).to_be_visible()
        print("PASS DESKTOP Inbox nested sort menu, keyboard and unchanged records",flush=True)

        # Destination labels use the full row width on desktop, not the
        # title-only action columns. Verify real geometry, including wrapping.
        long_project=create("Project","long source "+("LongProjectName "*12).strip(),{})
        source_short=create("Task","source geometry",{"due_date":"2000-01-01"},project_id=project["id"])
        source_long=create("Task","long title "+("longTaskName"*14),{
            "due_date":"2000-01-01","scheduled_at":"2000-01-01T09:30:00.000Z",
            "scheduled_has_time":True,"labels":"alpha, beta, gamma, delta, epsilon",
            "status":"doing","estimate_minutes":90,
        },project_id=long_project["id"])
        source_rows=[source_short,source_long]
        page.goto(url+"/lifeos#today")
        expect(page.locator(".today-page")).to_be_visible()

        def geometry(task):
            return row(task).evaluate("""el => {
                const rect = selector => {
                    const {x,y,width,height,right,bottom}=el.querySelector(selector).getBoundingClientRect();
                    return {x,y,width,height,right,bottom};
                };
                const name=el.querySelector('.task-meta-destination-name');
                return {
                    row:rect('.task-row-inner'), title:rect('.task-row-name'),
                    metadata:rect('.task-row-meta'), destination:rect('.task-meta-destination'),
                    action:rect('.task-row-desktop-actions'), menu:rect('.action-menu'),
                    textOverflow:name.scrollWidth>name.clientWidth,
                    lineHeight:parseFloat(getComputedStyle(el.querySelector('.task-row-name')).lineHeight)
                };
            }""")

        for width in (1280,900):
            page.set_viewport_size({"width":width,"height":800})
            for task,source in zip(source_rows,(project,long_project)):
                target=row(task)
                target.scroll_into_view_if_needed()
                expect(target.locator(".task-meta-destination-name")).to_have_text(source["title"])
                expect(target.locator(".task-meta-destination")).to_have_attribute("title",source["title"])
                page.mouse.move(1,1)
                before=geometry(task)
                assert abs(before["destination"]["right"]-before["row"]["right"])<=2,before
                assert before["title"]["right"]<=before["action"]["x"]+1,before
                assert before["metadata"]["y"]>=before["title"]["bottom"]-1,before
                assert before["destination"]["y"]>=before["menu"]["bottom"]-2,before
                target.hover()
                after=geometry(task)
                assert before==after,(before,after)
                check_width()
            narrow=geometry(source_long)
            if width==900:
                assert narrow["title"]["height"]>narrow["lineHeight"]*1.5,narrow
                assert narrow["textOverflow"],narrow
        page.set_viewport_size({"width":1280,"height":800})
        row(source_short).get_by_role("button",name="Actions for "+source_short["title"],exact=True).click()
        menu=page.get_by_role("group",name="Actions for "+source_short["title"],exact=True)
        expect(menu.get_by_role("button",name="Edit task",exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(menu).to_have_count(0)
        for task in source_rows:
            assert read(task)==task
            core("archive",{"id":task["id"],"expected_revision":task["revision"],"mutation_key":uuid.uuid4().hex})
        core("archive",{"id":long_project["id"],"expected_revision":long_project["revision"],"mutation_key":uuid.uuid4().hex})
        page.goto(url+"/lifeos#project:"+project["id"])
        expect(page.locator(".project-view")).to_be_visible()
        print("PASS DESKTOP destination alignment, wrapping, hover stability and unchanged records",flush=True)

        # Q opens global Quick Add with all applicable properties immediately available.
        page.locator("body").click(position={"x":1,"y":1})
        page.keyboard.press("q")
        form=page.get_by_role("dialog",name="Create task",exact=True)
        expect(form).to_be_visible()
        title=form.get_by_role("textbox",name="Task name",exact=True)
        expect(title).to_be_focused()
        tools=form.locator(".quick-add-toolbar")
        expect(tools).to_be_visible()
        expect(form.get_by_role("button",name="More properties",exact=True)).to_have_count(0)
        for option in ("Deadline","Scheduled","Priority","Project","Section","Status","Labels","Repeat"):
            expect(tools.get_by_role("button",name=option,exact=True)).to_be_visible()
        expect(form.get_by_role("button",name="Add task",exact=True)).to_be_disabled()
        # Keyboard navigation follows the visible rows even with optional attachments.
        buttons=tools.locator(".quick-add-tool")
        expected=buttons.evaluate_all("""buttons=>buttons.map(button=>{
            const rect=button.getBoundingClientRect();
            return [rect.top,rect.left,button.getAttribute('aria-label')||button.innerText];
        }).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(item=>item[2])""")
        assert expected[:5]==["Project","Scheduled","Deadline","Priority","Duration"]
        buttons.first.focus()
        for index,label in enumerate(expected):
            if index:
                page.keyboard.press("Tab")
            assert page.evaluate("document.activeElement.getAttribute('aria-label')||document.activeElement.innerText")==label
        tools.get_by_role("button",name="Status",exact=True).click()
        status_panel=form.get_by_role("group",name="Status",exact=True)
        expect(status_panel).to_be_visible()
        status_panel.get_by_role("button",name="Close Status options",exact=True).click()
        expect(title).to_have_value("")
        expect(tools).to_be_visible()
        title.focus()
        assert page.evaluate("document.querySelector('.app-shell > main').inert")
        verify_title_caret(page,form)
        quick_title=prefix+" quick"
        title.fill(quick_title)
        expect(form.get_by_role("button",name="Project",exact=True)).to_be_visible()
        title.press("ArrowDown")
        desc=form.get_by_role("textbox",name="Description",exact=True)
        expect(desc).to_be_focused()
        desc.fill("Quick add description")
        form.get_by_role("button",name="Project",exact=True).click()
        picker=form.get_by_role("group",name="Project",exact=True)
        picker.get_by_role("textbox",name="Search project",exact=True).fill(project["title"])
        expect(picker.get_by_role("option",name=project["title"],exact=True)).to_have_attribute("aria-selected","true")
        picker.get_by_role("textbox",name="Search project",exact=True).press("Enter")
        expect(picker).to_be_visible()
        picker.get_by_role("button",name="Close Project options",exact=True).click()
        expect(title).to_have_value(quick_title)
        expect(desc).to_have_value("Quick add description")
        form.get_by_role("button",name="Priority",exact=True).click()
        form.get_by_role("group",name="Priority",exact=True).get_by_role("button",name="High",exact=True).click()
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(form).to_have_count(0)
        quick=by_title(quick_title)
        assert quick["project_id"]==project["id"] and quick["data"]["description"]=="Quick add description"
        assert quick["data"]["priority"]=="high"
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")
        print("PASS DESKTOP global Quick Add, keyboard and searchable popover",flush=True)

        # A manual natural-language choice overrides only its own property.
        page.locator("body").click(position={"x":1,"y":1})
        page.keyboard.press("q")
        form=page.get_by_role("dialog",name="Create task",exact=True)
        conflict=prefix+" manual smart 2027-01-15"
        form.get_by_role("textbox",name="Task name",exact=True).fill(conflict+" {2027-01-20}")
        expect(form.locator(".quick-add-highlight mark")).to_have_count(2)
        form.get_by_role("button",name="Scheduled",exact=True).click()
        schedule=form.get_by_role("group",name="Scheduled",exact=True)
        assert schedule.evaluate("""el => {
            const months=el.querySelector('[data-calendar-scroll]');
            const hidden=node=>getComputedStyle(node).scrollbarWidth==='none' ||
                getComputedStyle(node,'::-webkit-scrollbar').display==='none';
            return hidden(el) && !hidden(months) && months.scrollHeight>months.clientHeight;
        }""")
        dates = schedule.locator("[data-calendar-day]")
        assert dates.evaluate_all("buttons => buttons.filter(b => b.tabIndex === 0).length") == 1
        scheduled_day = schedule.locator('[data-calendar-day="2027-01-15"]')
        scheduled_day.focus()
        for key, day in [("PageDown", "2027-02-15"), ("ArrowUp", "2027-02-08"),
                         ("Home", "2027-02-08"), ("PageUp", "2027-01-08")]:
            page.keyboard.press(key)
            expect(schedule.locator(f'[data-calendar-day="{day}"]')).to_be_focused()
            expect(scheduled_day).to_have_attribute("aria-pressed", "true")
        occupied=schedule.locator('[data-calendar-day="2027-01-02"]')
        assert int(occupied.get_attribute("data-calendar-task-count")) >= 1
        expect(occupied).to_have_attribute("aria-pressed","false")
        assert_calendar_dot(occupied)
        occupied.click()
        expect(occupied).to_have_attribute("aria-pressed","true")
        assert_calendar_dot(occupied)
        natural=schedule.get_by_role("textbox",name="Schedule from text",exact=True)
        natural.fill("2027-01-16 17:00")
        natural.press("Enter")
        expect(schedule).to_be_visible()
        expect(schedule.locator('[data-calendar-day="2027-01-16"]')).to_have_attribute("aria-pressed","true")
        expect(occupied).to_have_attribute("aria-pressed","false")
        assert_calendar_dot(occupied)
        print("PASS DESKTOP calendar load marker inside selected circle",flush=True)
        expect(form.locator(".quick-add-highlight mark")).to_have_count(2)
        schedule.get_by_role("button",name="Done",exact=True).click()
        expect(schedule).to_have_count(0)
        expect(form).to_be_visible()
        expect(form.locator(".quick-add-highlight mark")).to_have_count(1)
        expect(form.get_by_text("Manual choice takes priority.",exact=True)).to_be_visible()
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(form).to_have_count(0)
        overridden=by_title(conflict)
        assert overridden["data"]["scheduled_at"]=="2027-01-16T17:00:00.000Z"
        assert overridden["data"]["scheduled_has_time"] is True
        assert overridden["data"]["due_date"]=="2027-01-20"
        print("PASS DESKTOP explicit natural field choice overrides title without losing text",flush=True)

        # Resolve explicit project and section from the same raw title.
        page.locator("body").click(position={"x":1,"y":1})
        page.keyboard.press("q")
        form=page.get_by_role("dialog",name="Create task",exact=True)
        scoped_title=prefix+" scoped"
        title=form.get_by_role("textbox",name="Task name",exact=True)
        title.fill(scoped_title+' #project:"'+project["title"]+'" /"'+section["title"]+'" 2090-01-10 09:00-10:30')
        expect(form.locator(".quick-add-highlight mark")).to_have_count(3)
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(form).to_have_count(0)
        scoped=by_title(scoped_title)
        assert scoped["project_id"]==project["id"] and scoped["data"]["section_id"]==section["id"]
        assert scoped["data"]["scheduled_at"]=="2090-01-10T09:00:00.000Z" and scoped["data"]["estimate_minutes"]==90
        expect(row(scoped).locator(".task-row-duration")).to_have_text("1h 30m")
        print("PASS DESKTOP explicit destination, time range and saved duration metadata",flush=True)

        # Inline Enter continues in the same section; explicit button closes.
        lane=page.locator('.task-section[data-section-key="'+section["id"]+'"]')
        lane.get_by_role("button",name="Add task",exact=True).click()
        composer=lane.get_by_role("form",name="Quick add task",exact=True)
        expect(composer.locator(".quick-add-toolbar")).to_be_visible()
        expect(composer.get_by_role("button",name="More properties",exact=True)).to_have_count(0)
        for option in ("Deadline","Scheduled","Priority","Project","Section","Status","Labels","Repeat"):
            expect(composer.locator(".quick-add-toolbar").get_by_role("button",name=option,exact=True)).to_be_visible()
        first_title=prefix+" inline first"
        second_title=prefix+" inline second"
        composer.get_by_role("textbox",name="Task name",exact=True).fill(first_title+" 2027-01-15 16:30 {2027-01-20} p2 %smart for 1h30m @blocked")
        expect(composer.locator(".quick-add-highlight mark")).to_have_count(6)
        expect(composer.get_by_role("button",name="Scheduled",exact=True)).to_have_attribute("title","Scheduled: 15 Jan 16:30")
        expect(composer.get_by_role("button",name="Deadline",exact=True)).to_have_attribute("title","Deadline: 20 Jan")
        composer.get_by_role("textbox",name="Task name",exact=True).press("Enter")
        expect(composer.get_by_role("textbox",name="Task name",exact=True)).to_have_value("")
        expect(composer.get_by_role("textbox",name="Task name",exact=True)).to_be_focused()
        literal=second_title+" tomorrow"
        composer.get_by_role("textbox",name="Task name",exact=True).fill(literal)
        expect(composer.locator(".quick-add-highlight mark")).to_have_count(1)
        composer.get_by_role("button",name="Keep tomorrow as text",exact=True).click()
        expect(composer.locator(".quick-add-highlight mark")).to_have_count(0)
        expect(composer.get_by_role("textbox",name="Task name",exact=True)).to_have_value(literal)
        composer.get_by_role("button",name="Add task",exact=True).click()
        expect(composer).to_have_count(0)
        for name in (first_title,literal):
            result=by_title(name)
            assert result["project_id"]==project["id"] and result["data"]["section_id"]==section["id"]
        smart=by_title(first_title)
        assert smart["data"]["scheduled_at"]=="2027-01-15T16:30:00.000Z"
        assert smart["data"]["scheduled_has_time"] is True and smart["data"]["due_date"]=="2027-01-20"
        assert smart["data"]["priority"]=="high" and smart["data"]["labels"]=="smart"
        assert smart["data"]["estimate_minutes"]==90 and smart["data"]["status"]=="blocked"
        assert not by_title(literal)["data"].get("scheduled_at")
        print("PASS DESKTOP consecutive inline creation, smart dates, literal rejection and inherited scope",flush=True)

        # Crossing the mobile breakpoint must update inline commands without navigation.
        inline_action=row(parent).get_by_role("button",name="Edit inline "+parent["title"],exact=True,include_hidden=True)
        expect(inline_action).to_have_count(1)
        page.set_viewport_size({"width":760,"height":800})
        expect(row(parent)).to_be_visible()
        expect(inline_action).to_have_count(0)
        page.set_viewport_size({"width":761,"height":800})
        expect(inline_action).to_have_count(1)
        page.set_viewport_size({"width":1280,"height":800})

        # Alt-click opens an inline edit; CAS update, exact replay and no duplicate.
        row(parent).get_by_role("button",name=parent["title"],exact=True).click(modifiers=["Alt"])
        inline=page.get_by_role("form",name="Edit task inline",exact=True)
        expect(inline).to_be_visible()
        changed_title=prefix+" inline renamed parent"
        inline.get_by_role("textbox",name="Task name",exact=True).fill(changed_title)
        requests=[]
        def lose(route):
            args=route.request.post_data_json
            if args.get("id")!=parent["id"] or args.get("title")!=changed_title:
                route.continue_()
                return
            requests.append(args)
            if len(requests)==1:
                assert route.fetch().json()["status"]=="ok"
                route.fulfill(status=200,json={"unexpected":True})
            else:
                route.continue_()
        page.route("**/api/lifeos/v1/update",lose)
        inline.get_by_role("button",name="Save",exact=True).click()
        retry=inline.get_by_role("button",name="Retry request",exact=True)
        expect(retry).to_be_visible()
        expect(inline.get_by_role("textbox",name="Task name",exact=True)).to_be_disabled()
        retry.click()
        expect(inline).to_have_count(0)
        page.unroute("**/api/lifeos/v1/update",lose)
        assert len(requests)==2 and requests[0]==requests[1]
        updated=read(parent)
        assert updated["title"]==changed_title and updated["revision"]==parent["revision"]+1
        assert updated["data"]["description"]=="Preserve description" and updated["data"]["section_id"]==section["id"]
        saved_title = row(parent).get_by_role("button",name=changed_title,exact=True)
        expect(saved_title).to_be_focused()
        saved_title.focus()
        page.keyboard.press("Control+e")
        expect(inline).to_be_visible()
        inline.get_by_role("textbox",name="Task name",exact=True).fill("Discarded title")
        inline.get_by_role("button",name="Cancel",exact=True).click()
        expect(inline).to_have_count(0)
        expect(saved_title).to_be_focused()
        assert read(parent)["title"]==changed_title
        print("PASS DESKTOP inline edit, keyboard, cancellation and immutable replay",flush=True)

        row(parent).get_by_role("button",name=changed_title,exact=True).click()
        expect(detail()).to_be_visible()
        expect(detail().get_by_role("complementary",name="Task properties")).to_be_visible()
        expect(detail().get_by_role("textbox")).to_have_count(0)
        expect(detail().get_by_role("button",name=child["title"],exact=True)).to_be_visible()
        assert detail().evaluate("""el=>{
            const body=el.querySelector('.mobile-task-view-scroll').getBoundingClientRect();
            const props=el.querySelector('.desktop-task-properties').getBoundingClientRect();
            return body.right<=props.left+1 && body.width>props.width;
        }""")
        check_width()
        page.screenshot(path=str(output/"desktop-task-view.png"))
        print("PASS DESKTOP two-column read-first task detail",flush=True)

        # Independent property popover: change only priority, do not close detail.
        detail().get_by_role("button",name="Priority",exact=True).click()
        priority=field("priority")
        expect(priority).to_be_visible()
        assert priority.locator("xpath=..").evaluate("""el=>{
            const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1;
        }""")
        priority.get_by_role("button",name="Urgent",exact=True).click()
        with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==parent["id"]) as saved:
            priority.get_by_role("button",name="Done",exact=True).click()
        assert saved.value.request.post_data_json["data"]=={"priority":"urgent"}
        assert "title" not in saved.value.request.post_data_json
        expect(detail().get_by_role("button",name="Priority",exact=True)).to_contain_text("urgent")
        latest=read(parent)
        assert latest["data"]=={**updated["data"],"priority":"urgent"}

        detail().get_by_role("button",name="Edit task name",exact=True).click()
        title_form=field("title")
        final_title=prefix+" detail renamed parent"
        title_form.get_by_role("textbox",name="Task name",exact=True).fill(final_title)
        title_form.get_by_role("button",name="Save",exact=True).click()
        expect(detail().get_by_role("button",name="Edit task name",exact=True)).to_have_text(final_title)
        detail().get_by_role("button",name="Edit description",exact=True).click()
        description=field("description")
        description.get_by_placeholder("Add details").fill("Unsaved replacement")
        page.keyboard.press("Escape")
        expect(detail().get_by_role("button",name="Edit description",exact=True)).to_contain_text("Preserve description")
        assert read(parent)["data"]["description"]=="Preserve description"
        print("PASS DESKTOP independent anchored property and content edits",flush=True)

        detail().get_by_role("button",name="Add subtask",exact=True).click()
        form=detail().get_by_role("form",name="Add subtask",exact=True)
        child_title=prefix+" created child"
        form.get_by_role("textbox",name="Task name",exact=True).fill(child_title)
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(detail().get_by_role("button",name=child_title,exact=True)).to_be_visible()
        created=by_title(child_title)
        assert created["data"]["parent_id"]==parent["id"] and created["data"]["section_id"]==section["id"]
        detail().get_by_role("button",name=child_title,exact=True).click()
        expect(detail().get_by_role("button",name="Edit task name",exact=True)).to_have_text(child_title)
        detail().get_by_role("button",name="Back to parent task",exact=True).click()
        expect(detail().get_by_role("button",name="Edit task name",exact=True)).to_have_text(final_title)
        detail().get_by_role("button",name="Complete "+child_title,exact=True).click()
        expect(detail().get_by_role("button",name="Reopen "+child_title,exact=True)).to_be_visible(timeout=15000)
        assert read(created)["data"]["status"] in ("done","completed")
        next_button=detail().get_by_role("button",name="Next task",exact=True)
        previous_button=detail().get_by_role("button",name="Previous task",exact=True)
        if next_button.is_enabled():
            next_button.click()
        else:
            expect(previous_button).to_be_enabled()
            previous_button.click()
        expect(detail().get_by_role("button",name="Edit task name",exact=True)).not_to_have_text(final_title)
        detail().get_by_role("button",name="Close task",exact=True).click()
        expect(detail()).to_have_count(0)
        assert page.evaluate("!document.querySelector('.app-shell > main').inert")
        assert not errors,errors
        print("PASS DESKTOP subtask creation, completion, sibling navigation and close",flush=True)

        # A structured recurrence is created through the real composer,
        # completed through the circle and restored as one transaction.
        page.goto(url+"/lifeos#project:"+project["id"])
        lane=page.locator('.task-section[data-section-key="'+section["id"]+'"]')
        lane.get_by_role("button",name="Add task",exact=True).click()
        form=lane.get_by_role("form",name="Quick add task",exact=True)
        recurring_title=prefix+" cadence"
        form.get_by_role("textbox",name="Task name",exact=True).fill(recurring_title+" every 3 days from 2090-01-01 {2090-02-01}")
        expect(form.locator(".quick-add-highlight mark")).to_have_count(2)
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(form).to_have_count(0)
        original=by_title(recurring_title)
        assert original["data"]["recurrence"]["interval"]==3
        assert original["data"]["scheduled_at"]=="2090-01-01T12:00:00.000Z"
        assert original["data"]["due_date"]=="2090-02-01" and not original["data"].get("repeat")
        assert original["project_id"]==project["id"] and original["data"]["section_id"]==section["id"]
        expect(row(original)).to_be_visible()
        expect(row(original).locator(".task-row-repeat")).to_contain_text("Every 3 days")
        row(original).get_by_role("button",name="Complete "+recurring_title,exact=True).click()
        # A previous task's Undo may still be visible during the exit animation.
        # Wait for the receipt-specific action, not merely a generic button.
        undo=page.get_by_title("Undo completion of "+recurring_title,exact=True)
        expect(undo).to_be_visible()
        expect(row(original)).to_have_count(0)
        rows=core("list",{"kind":"Task","query":recurring_title,"full":True,"limit":50})["items"]
        assert len(rows)==2,rows
        successor=next(item for item in rows if item["id"]!=original["id"])
        assert successor["data"]["scheduled_at"]=="2090-01-04T12:00:00.000Z"
        assert successor["data"]["due_date"]=="2090-02-01"
        with page.expect_response(lambda r:r.url.endswith("/restore_tree") and r.request.post_data_json.get("id")==original["id"]) as restored:
            undo.click()
        assert restored.value.json()["status"]=="ok"
        expect(row(original)).to_be_visible()
        expect(row(successor)).to_have_count(0)
        assert read(original)["data"]["status"]=="todo"
        assert read(successor)["archived_at"]
        row(original).get_by_role("button",name=recurring_title,exact=True).click()
        detail().get_by_role("button",name="Repeat",exact=True).click()
        panel=field("repeat")
        panel.get_by_placeholder("Daily, weekly, каждый день").fill("every 2 weeks from 2090-01-02")
        panel.get_by_role("button",name="Done",exact=True).click()
        expect(panel).to_have_count(0)
        updated=read(original)
        assert updated["data"]["recurrence"]["unit"]=="week" and updated["data"]["recurrence"]["interval"]==2
        assert updated["data"]["scheduled_at"]=="2090-01-02T12:00:00.000Z"
        assert updated["data"]["due_date"]=="2090-02-01"
        detail().get_by_role("button",name="Scheduled",exact=True).click()
        schedule=field("schedule")
        natural=schedule.get_by_role("textbox",name="Schedule from text",exact=True)
        natural.fill("every last day of the month starting 2090-01-01")
        natural.press("Enter")
        expect(schedule.get_by_role("button",name="Repeat",exact=True)).to_contain_text("last day")
        assert read(original)==updated
        schedule.get_by_role("button",name="Done",exact=True).click()
        expect(schedule).to_have_count(0)
        updated=read(original)
        assert updated["data"]["recurrence"]["lastMonthDay"] is True
        assert updated["data"]["scheduled_at"]=="2090-01-31T12:00:00.000Z"
        assert updated["data"]["due_date"]=="2090-02-01"
        detail().get_by_role("button",name="Repeat",exact=True).click()
        panel=field("repeat")
        panel.get_by_role("button",name="Clear repeat",exact=True).click()
        panel.get_by_role("button",name="Done",exact=True).click()
        expect(panel).to_have_count(0)
        cleared=read(original)
        assert cleared["data"]["recurrence"] is None and cleared["data"]["scheduled_at"]==updated["data"]["scheduled_at"]
        detail().get_by_role("button",name="Close task",exact=True).click()
        assert not errors,errors
        print("PASS DESKTOP structured recurrence create, complete, undo, edit and clear",flush=True)

        legacy=create("Task","legacy recurrence",{"repeat":"каждое вс","due_date":"2090-01-15",
            "scheduled_at":"2090-01-13T08:12:34.567Z","scheduled_has_time":True,"section_id":section["id"]},project_id=project["id"])
        # The fixture was inserted directly through the API. Reload the
        # active route so the app starts from a fresh catalog snapshot.
        page.reload()
        expect(row(legacy)).to_be_visible()
        separate_creates=[]
        def observe_legacy_write(request):
            if request.url.endswith("/api/lifeos/v1/create"):
                separate_creates.append(request.post_data_json)
        page.on("request",observe_legacy_write)
        with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/complete_tree") and r.request.post_data_json.get("id")==legacy["id"]) as completed:
            row(legacy).get_by_role("button",name="Complete "+legacy["title"],exact=True).click()
        result=completed.value.json()
        assert result["status"]=="ok",result
        assert completed.value.request.post_data_json["legacy_zone"]=="UTC"
        assert not separate_creates,separate_creates
        next_legacy=next(item for item in result["records"] if item["id"]!=legacy["id"])
        assert next_legacy["data"]["repeat"]=="каждое вс"
        assert next_legacy["data"]["scheduled_at"].endswith("T08:12:34.567Z")
        from datetime import date
        assert date.fromisoformat(next_legacy["data"]["due_date"]).weekday()==6
        assert (date.fromisoformat(next_legacy["data"]["due_date"])-date.fromisoformat(next_legacy["data"]["scheduled_at"][:10])).days==2
        undo=page.get_by_title("Undo completion of "+legacy["title"],exact=True)
        expect(undo).to_be_visible()
        with page.expect_response(lambda r:r.url.endswith("/restore_tree") and r.request.post_data_json.get("id")==legacy["id"]) as restored:
            undo.click()
        assert restored.value.json()["status"]=="ok"
        expect(row(legacy)).to_be_visible()
        expect(row(next_legacy)).to_have_count(0)
        assert read(legacy)["data"]["status"]=="todo" and read(next_legacy)["archived_at"]
        page.remove_listener("request",observe_legacy_write)
        assert not errors,errors
        print("PASS DESKTOP legacy recurrence uses a single atomic receipt and undo",flush=True)

        # Long titles must remain editable without allowing the composer to grow offscreen.
        lane.get_by_role("button",name="Add task",exact=True).click()
        form=lane.get_by_role("form",name="Quick add task",exact=True)
        marker=prefix+" extended"
        long_title=marker+" "+"Длинно"*400
        textarea=form.get_by_role("textbox",name="Task name",exact=True)
        textarea.fill(long_title)
        expect(textarea).to_have_value(long_title)
        assert textarea.evaluate("el=>el.maxLength===-1 && el.scrollHeight>el.clientHeight && el.clientHeight<=160")
        textarea.evaluate("el=>{el.scrollTop=el.scrollHeight;}")
        page.wait_for_function("""() => {const t=document.querySelector('.quick-add-title-wrap textarea'), h=document.querySelector('.quick-add-highlight');return t&&h&&t.scrollTop>0&&Math.abs(t.scrollTop-h.scrollTop)<3;}""")
        check_width()
        form.get_by_role("button",name="Add task",exact=True).click()
        expect(form).to_have_count(0)
        long_record=next(item for item in core("list",{"kind":"Task","query":marker,"full":True})["items"] if item["title"]==long_title)
        expect(row(long_record).locator(".task-row-name")).to_have_text(long_title)
        row(long_record).locator(".task-row-title").click()
        detail().get_by_role("button",name="Edit task name",exact=True).click()
        title_form=field("title")
        renamed=long_title+" Завершение"
        title_form.get_by_role("textbox",name="Task name",exact=True).fill(renamed)
        title_form.get_by_role("button",name="Save",exact=True).click()
        expect(detail().get_by_role("button",name="Edit task name",exact=True)).to_have_text(renamed)
        assert read(long_record)["title"]==renamed
        detail().get_by_role("button",name="Close task",exact=True).click()
        page.reload()
        expect(row(long_record).locator(".task-row-name")).to_have_text(renamed)
        check_width()
        print("PASS DESKTOP long title create, edit, scroll and reload",flush=True)
    except Exception:
        page.screenshot(path=str(output/"desktop-task-failure.png"))
        raise
    finally:
        context.close()
        browser.close()
