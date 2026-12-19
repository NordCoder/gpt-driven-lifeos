"""Mobile task UX acceptance against synthetic Core; never a deployed workspace."""
from pathlib import Path
import json
import os
import sys
import traceback
import uuid
from playwright.sync_api import sync_playwright, expect
from task_touch_gesture import TaskTouch, long_press_drag, point
from project_tree_acceptance import verify_project_tree
from appearance_acceptance import verify_appearance
from project_editor_acceptance import verify_project_editor
from calendar_dot_acceptance import assert_calendar_dot
from elapsed_schedule_acceptance import verify_elapsed_schedule
from task_title_caret_acceptance import verify_title_caret
from editing_viewport_acceptance import verify_task_keyboard_geometry, viewport_geometry

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

failures = []
with sync_playwright() as pw:
    for engine in ("chromium", "webkit"):
        browser = (pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
                   if engine == "chromium" else pw.webkit.launch(headless=True))
        context = browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, timezone_id="UTC", user_agent=pw.devices["iPhone 13"]["user_agent"])
        context.tracing.start(screenshots=True, snapshots=True, sources=False)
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

        prefix="Mobile UX "+engine+" "+uuid.uuid4().hex[:6]
        def create(kind, suffix, data, **scope):
            return core("create",{"kind":kind,"title":prefix+" "+suffix,"data":data,
                                  "mutation_key":uuid.uuid4().hex,**scope})["record"]
        def read(row):
            return core("get",{"id":row["id"]})["record"]
        def view():
            return page.locator(".mobile-task-view")
        def field(name):
            return page.locator('.mobile-task-field[data-mobile-field="'+name+'"]')
        def check_width():
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), page.evaluate("""() => ({
                width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
                overflowing: [...document.querySelectorAll('body *')].filter(el => {
                    const r=el.getBoundingClientRect();return r.width && r.right>innerWidth+1;
                }).slice(0,12).map(el=>[el.tagName,el.className,el.getBoundingClientRect().right])
            })""")

        def assert_compact_footer(form, action, destination=None):
            footer=form.locator(".quick-add-footer")
            expect(footer).to_be_visible()
            button=footer.get_by_role("button",name=action,exact=True)
            expect(button).to_be_visible()
            if destination is not None:
                if action=="Add task":
                    expect(footer.get_by_role("button",name="Project",exact=True).locator(".quick-add-tool-value")).to_have_text(destination)
                else:
                    expect(footer.locator(":scope > span")).to_have_text(destination)
            if action == "Save":
                expect(footer.locator(":scope > span")).to_have_count(0)
            geometry=footer.evaluate("""(el, action) => {
                const f=el.getBoundingClientRect();
                const b=el.querySelector('button[aria-label="'+action+'"]').getBoundingClientRect();
                const sheet=el.closest('.mobile-task-composer').getBoundingClientRect();
                const label=el.querySelector(':scope > span, .mobile-create-tools');
                const l=label?.getBoundingClientRect();
                const visible=label && getComputedStyle(label).display!=='none';
                return {
                    footerHeight:f.height, buttonHeight:b.height, buttonWidth:b.width,
                    extraHeight:sheet.bottom-f.bottom+f.height-b.height,
                    fits:b.top>=f.top-1 && b.bottom<=f.bottom+1 &&
                        b.left>=f.left-1 && b.right<=f.right+1 &&
                        b.top>=0 && b.bottom<=innerHeight+1,
                    oneRow:!visible || (l.right<=b.left+1 &&
                        Math.abs((l.top+l.bottom-b.top-b.bottom)/2)<=2),
                    noOverflow:el.scrollWidth<=el.clientWidth+1
                };
            }""",action)
            assert 44<=geometry["buttonHeight"]<=48,geometry
            assert geometry["buttonWidth"]>=44,geometry
            assert geometry["footerHeight"]<=54,geometry
            assert geometry["extraHeight"]<=11,geometry
            assert geometry["fits"] and geometry["oneRow"] and geometry["noOverflow"],geometry

        try:
            verify_project_editor(page,core,url,mobile=True)
            verify_appearance(page,core,url,mobile=True)
            verify_project_tree(page,core,url,mobile=True)
            verify_elapsed_schedule(page,core,url,mobile=True)
            # Observe the actual gesture/click and surface transitions without
            # changing application handlers, delaying taps, or forcing clicks.
            page.evaluate("""() => {
                const entries = [];
                const describe = el => el instanceof Element
                    ? [el.tagName, el.getAttribute('aria-label'), el.getAttribute('class')].join('|')
                    : String(el?.nodeName || '');
                const dialogs = () => [...document.querySelectorAll('[role="dialog"]')]
                    .map(el => describe(el) + '|' + (el.getAttribute('data-mobile-field') || ''));
                const record = (kind, details = {}) => {
                    entries.push({time: Math.round(performance.now()), kind, ...details,
                        active: describe(document.activeElement), dialogs: dialogs()});
                    if (entries.length > 200) entries.shift();
                };
                const eventDetails = event => {
                    const point = event.changedTouches?.[0] || event;
                    return {target: describe(event.target), trusted: event.isTrusted,
                        prevented: event.defaultPrevented, pointer: event.pointerType,
                        x: point.clientX, y: point.clientY};
                };
                for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel',
                    'pointerdown', 'pointerup', 'pointercancel', 'click', 'focusin', 'focusout', 'scroll']) {
                    document.addEventListener(type, event => record(type, eventDetails(event)),
                        {capture: true, passive: true});
                }
                window.addEventListener('click', event => record('click-bubble', eventDetails(event)));
                let previous = JSON.stringify(dialogs());
                new MutationObserver(() => {
                    const next = JSON.stringify(dialogs());
                    if (previous !== next) {
                        previous = next;
                        record('dialog-change');
                    }
                }).observe(document.body, {childList: true, subtree: true});
                window.__mobileTaskDiagnostics = () => ({
                    entries,
                    viewport: {width: innerWidth, height: innerHeight,
                        visualHeight: visualViewport?.height, offsetTop: visualViewport?.offsetTop},
                    addSubtask: (() => {
                        const el = document.querySelector('.mobile-task-add-child');
                        if (!el) return null;
                        const r = el.getBoundingClientRect();
                        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                        return {rect: r.toJSON(), disabled: el.disabled, hit: describe(hit),
                            hitWithin: el.contains(hit)};
                    })()
                });
            }""")
            first=create("Task","menu Z",{"position":1000,"priority":"low"})
            second=create("Task","menu A",{"position":2000,"priority":"urgent"})
            snapshot=[read(first),read(second)]
            page.goto(url+"/lifeos#inbox")
            expect(page.locator(".inbox-unified")).to_be_visible()
            expect(page.locator(".inbox-unified .task-list-filter")).to_have_count(0)
            # The touch header now uses a real HTML select. Headless engines
            # can exercise its options, but cannot render the physical iOS UIMenu.
            trigger=page.get_by_role("combobox",name="Inbox options",exact=True)
            expect(trigger).to_be_visible()
            expect(page.get_by_role("button",name="Inbox options",exact=True)).to_have_count(0)
            for width in (390,320):
                page.set_viewport_size({"width":width,"height":844})
                expect(trigger.locator("option:checked")).to_have_text("Manual order")
                expect(trigger.locator('optgroup[label="Sorting"] option')).to_have_count(5)
                rect=trigger.bounding_box()
                assert rect["width"]>=44 and rect["height"]>=44,rect
                assert rect["x"]>=0 and rect["x"]+rect["width"]<=width+1,rect
                assert trigger.evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
                }""")
                check_width()
                page.screenshot(path=str(output/("inbox-native-trigger-"+engine+"-"+str(width)+".png")))
                trigger.select_option(label="Title")
                expect(trigger.locator("option:checked")).to_have_text("Title")
                ids=lambda:page.locator(".inbox-unified .task-row[data-task-id]").evaluate_all("nodes=>nodes.map(n=>n.dataset.taskId)")
                assert ids().index(second["id"])<ids().index(first["id"])
                expect(page.locator(".inbox-unified .task-order-handle")).to_have_count(0)
                trigger.select_option(label="Manual order")
                expect(trigger.locator("option:checked")).to_have_text("Manual order")
                assert ids().index(first["id"])<ids().index(second["id"])
            # Refresh is a command, not a persistent selected value.
            for index in range(2):
                new_task=create("Task","native refresh "+str(index),{})
                trigger.select_option(label="Refresh workspace")
                expect(trigger.locator("option:checked")).to_have_text("Manual order")
                expect(page.locator('.task-row[data-task-id="'+new_task["id"]+'"]')).to_be_visible()
                expect(trigger).not_to_have_attribute("aria-busy","true")
                core("archive",{"id":new_task["id"],"expected_revision":new_task["revision"],"mutation_key":uuid.uuid4().hex})
            assert [read(first),read(second)]==snapshot
            for task in snapshot:
                core("archive",{"id":task["id"],"expected_revision":task["revision"],"mutation_key":uuid.uuid4().hex})
            page.set_viewport_size({"width":390,"height":844})
            print("PASS mobile Inbox native select, repeatable refresh and unchanged records "+engine,flush=True)
            if engine == "chromium":
                nav = page.locator(".mobile-nav")
                inbox = nav.get_by_role("button", name="Inbox", exact=True)
                today = nav.get_by_role("button", name="Today", exact=True)
                history = page.evaluate("history.length")
                for cancel in (True, False):
                    finger = TaskTouch(page,inbox)
                    try:
                        finger.start()
                        x,y = point(today)
                        finger.move(x,y)
                        expect(nav.locator(".active")).to_have_text("Today")
                        expect(inbox).to_have_attribute("aria-current","page")
                        if cancel:
                            finger.move(x,y-90)
                            expect(nav.locator(".active")).to_have_text("Inbox")
                        finger.end()
                    finally:
                        finger.close()
                    expect(inbox if cancel else today).to_have_attribute("aria-current","page")
                    assert page.evaluate("history.length") == history + (0 if cancel else 1)
                inbox.tap()
                expect(inbox).to_have_attribute("aria-current","page")
                print("PASS touch preview, cancellation and single navigation on tab release",flush=True)
            project=create("Project","project",{})
            section=create("Section","section",{"scope_type":"project","scope_id":project["id"],"position":1000})
            parent=create("Task","parent",{
                "description":"Preserve description","priority":"high","labels":"alpha",
                "status":"doing","due_date":"2027-01-03","section_id":section["id"],
                "scheduled_at":"2027-01-02T09:30:00.000Z","scheduled_has_time":True,
            },project_id=project["id"])
            child=create("Task","existing child",{"parent_id":parent["id"],"section_id":section["id"]},project_id=project["id"])
            page.goto(url+"/lifeos#project:"+project["id"])
            expect(page.locator(".project-view")).to_be_visible()
            project_menu=page.get_by_role("combobox",name="Project options",exact=True)
            expect(project_menu).to_be_visible()
            expect(page.locator(".project-view .task-list-filter, .project-view .project-metrics")).to_have_count(0)
            project_menu.select_option(label="doing")
            expect(project_menu.locator('optgroup[label="Filter by status · doing"]')).to_have_count(1)
            expect(page.locator(".project-view .task-order-handle")).to_have_count(0)
            project_menu.select_option(label="All statuses")
            project_menu.select_option(label="Title")
            expect(project_menu.locator("option:checked")).to_have_text("Title")
            project_menu.select_option(label="Manual order")
            expect(project_menu.locator("option:checked")).to_have_text("Manual order")
            assert read(parent)==parent
            for width in (320,390):
                page.set_viewport_size({"width":width,"height":844})
                rect=project_menu.bounding_box()
                assert rect["width"]>=44 and rect["height"]>=44 and rect["x"]+rect["width"]<=width+1,rect
                check_width()
            print("PASS mobile native project menu, status, sorting and geometry "+engine,flush=True)
            # Isolated fixtures keep the remaining parent/child tests unchanged.
            gesture_project=create("Project","gesture project",{})
            source_section=create("Section","gesture source",{"scope_type":"project","scope_id":gesture_project["id"],"position":1000})
            dest_section=create("Section","gesture destination",{"scope_type":"project","scope_id":gesture_project["id"],"position":2000})
            first_drag=create("Task","gesture first",{"section_id":source_section["id"],"position":1024},project_id=gesture_project["id"])
            second_drag=create("Task","gesture second",{"section_id":source_section["id"],"position":2048},project_id=gesture_project["id"])
            drag_child=create("Task","gesture child",{"section_id":source_section["id"],"parent_id":second_drag["id"]},project_id=gesture_project["id"])
            page.goto(url+"/lifeos#project:"+gesture_project["id"])
            expect(page.locator(".header h1")).to_have_text(gesture_project["title"])
            source_lane=page.locator('.task-section[data-section-key="'+source_section["id"]+'"]')
            dest_lane=page.locator('.task-section[data-section-key="'+dest_section["id"]+'"]')
            title=source_lane.get_by_role("button",name=second_drag["title"],exact=True)
            expect(source_lane.locator(".task-order-handle")).to_have_count(0)
            expect(source_lane.locator(".is-touch-order")).to_have_count(3)
            title.tap()
            expect(view()).to_be_visible()
            view().get_by_role("button",name="Close task",exact=True).tap()
            expect(view()).to_have_count(0)
            overlay=page.locator(".task-order-overlay")
            # Movement before activation cancels drag and must not reorder.
            title.scroll_into_view_if_needed()
            early=TaskTouch(page,title,engine)
            try:
                early.start()
                early.move(early.x,early.y-28,steps=1)
                page.wait_for_timeout(350)
                expect(overlay).to_have_count(0)
                early.end()
            finally:
                early.close()
            assert read(second_drag)==second_drag
            expect(view()).to_have_count(0)
            child_title=source_lane.get_by_role("button",name=drag_child["title"],exact=True)
            child_title.scroll_into_view_if_needed()
            child_touch=TaskTouch(page,child_title,engine)
            try:
                child_touch.start()
                page.wait_for_timeout(350)
                expect(overlay).to_have_text(drag_child["title"])
                child_touch.end()
                expect(overlay).to_have_count(0)
            finally:
                child_touch.close()
            assert read(drag_child)==drag_child
            title.scroll_into_view_if_needed()
            dest_lane.get_by_role("button",name=dest_section["title"],exact=True).scroll_into_view_if_needed()
            long_press_drag(page,title,dest_lane.get_by_role("button",name=dest_section["title"],exact=True),overlay,engine)
            expect(page.get_by_text("Task order saved",exact=True)).to_be_visible()
            expect(dest_lane.get_by_role("button",name=second_drag["title"],exact=True)).to_be_visible()
            expect(dest_lane.get_by_role("button",name=drag_child["title"],exact=True)).to_be_visible()
            expect(view()).to_have_count(0)
            assert read(second_drag)["data"]["section_id"]==dest_section["id"]
            assert read(drag_child)["data"]["section_id"]==dest_section["id"]
            assert read(drag_child)["data"]["parent_id"]==second_drag["id"]
            assert read(first_drag)==first_drag
            page.goto(url+"/lifeos#project:"+project["id"])
            expect(page.locator(".header h1")).to_have_text(project["title"])
            print("PASS mobile long-press section move and gesture isolation "+engine,flush=True)
            # Universal search is available on every route, including unfilterable ones.
            search_trigger=page.get_by_role("button",name="Search workspace",exact=True)
            for route in ("home","today","week","calendar","project:"+project["id"]):
                page.goto(url+"/lifeos#"+route)
                expect(search_trigger).to_be_visible()
                expect(page.locator(".header-filter, .mobile-filter-toggle")).to_have_count(0)
                search_trigger.tap()
                palette=page.get_by_role("dialog",name="Command palette",exact=True)
                expect(palette).to_be_visible()
                search=palette.get_by_role("textbox",name="Search all records",exact=True)
                expect(search).to_be_focused()
                if route=="home":
                    expect(palette.get_by_role("group",name="Search scope",exact=True)).to_have_count(0)
                for width,height in ((320,440),(390,844)):
                    page.set_viewport_size({"width":width,"height":height})
                    search.fill(parent["title"])
                    expect(palette.get_by_role("button",name=parent["title"]+" Task · "+project["title"],exact=True)).to_be_visible()
                    check_width()
                    rect=palette.bounding_box()
                    assert rect["x"]>=0 and rect["y"]>=0 and rect["x"]+rect["width"]<=width+1 and rect["y"]+rect["height"]<=height+1,rect
                if route=="today":
                    width_before=search.bounding_box()["width"]
                    palette.get_by_role("button", name="Clear search text", exact=True).tap()
                    expect(search).to_be_focused()
                    assert search.bounding_box()["width"] == width_before
                    search.fill(parent["title"])
                    with viewport_geometry(page) as viewport:
                        viewport(218, 26)
                        expect(palette).to_have_attribute("data-low", "")
                        assert palette.evaluate("""node=>{
                            const results=node.querySelector('.command-results');
                            const bounds=node.getBoundingClientRect();
                            return bounds.top>=26 && bounds.bottom<=245 && results.clientHeight>=58 &&
                              results.scrollWidth<=results.clientWidth+1;
                        }""")
                    palette.get_by_role("button",name="This view",exact=True).tap()
                    expect(palette.get_by_role("textbox",name="Filter this view",exact=True)).to_be_focused()
                    palette.get_by_role("button",name="Tasks",exact=True).tap()
                    expect(search).to_be_focused()
                    expect(search).to_have_value(parent["title"])
                palette.get_by_role("button",name="Close command palette",exact=True).tap()
                expect(palette).to_have_count(0)
                expect(search_trigger).to_be_focused()
            print("PASS mobile universal search availability and viewport "+engine,flush=True)
            parent_row=page.locator('.task-row[data-task-id="'+parent["id"]+'"]')
            expect(parent_row.locator(".task-row-name")).to_have_css("font-size","16px")
            expect(parent_row.locator(".task-row-circle")).to_have_css("width","22px")
            expect(parent_row.locator(".task-row-meta")).to_have_css("font-size","13px")
            expect(parent_row.locator(".task-meta-line")).to_have_count(2)
            assert parent_row.evaluate("""el => {
                const name=el.querySelector('.task-row-name').getBoundingClientRect();
                const title=el.querySelector('.task-row-title').getBoundingClientRect();
                const check=el.querySelector('.task-row-check').getBoundingClientRect();
                const circle=el.querySelector('.task-row-circle').getBoundingClientRect();
                const dates=el.querySelector('.task-meta-line:first-child').getBoundingClientRect();
                const labels=el.querySelector('.task-meta-line:last-child').getBoundingClientRect();
                const divider=getComputedStyle(el,'::after');
                return title.height>=44 && check.height>=44 && check.width>=44 &&
                    Math.abs(circle.top+circle.height/2-name.top-10.5)<=2 &&
                    dates.top>=name.bottom && labels.top>=dates.bottom &&
                    Math.abs(dates.left-name.left)<=1 && Math.abs(labels.left-name.left)<=1 &&
                    Math.abs(parseFloat(divider.insetInlineStart)-(name.left-el.getBoundingClientRect().left))<=1 &&
                    divider.height==='1px';
            }""")
            page.screenshot(path=str(output/("task-row-"+engine+".png")))
            with page.expect_response(lambda response:
                    response.url.endswith("/api/lifeos/v1/list") and
                    response.request.post_data_json.get("task_context_id")==parent["id"]) as details:
                parent_row.get_by_role("button",name=parent["title"],exact=True).tap()
            payload=details.value.json()
            assert sorted(row["id"] for row in payload["items"])==sorted([parent["id"],child["id"]])
            assert payload["next_cursor"] is None
            expect(view()).to_be_visible()
            expect(view().get_by_role("textbox")).to_have_count(0)
            expect(view().get_by_role("button",name=child["title"],exact=True)).to_be_visible()
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_contain_text(parent["title"])
            check_width()
            print("PASS mobile task read view "+engine,flush=True)

            def swipe_grip(sheet, distance):
                grip=sheet.locator(".mobile-task-grabber-area")
                box=grip.bounding_box()
                assert box and box["height"]>=28
                x=box["x"]+box["width"]/2
                y=box["y"]+box["height"]/2
                if engine=="chromium":
                    session=context.new_cdp_session(page)
                    try:
                        # Chromium's raw dispatchTouchEvent drag consumes the
                        # next tap even on a static HTML page. Use its native
                        # gesture synthesizer, which completes the gesture
                        # lifecycle without suppressing the next activation.
                        session.send("Input.synthesizeScrollGesture",{
                            "x":x,"y":y,"xDistance":0,"yDistance":distance,
                            "speed":500,"gestureSourceType":"touch","preventFling":True,
                        })
                    finally:
                        session.detach()
                else:
                    # Playwright WebKit exposes native taps, but no touch drag
                    # API. A real mouse drag exercises the same captured
                    # Pointer Events path; Chromium above covers touch drag.
                    page.mouse.move(x, y)
                    page.mouse.down()
                    page.mouse.move(x, y + distance, steps=5)
                    page.mouse.up()

            assert view().evaluate("el=>el.getBoundingClientRect().height <= visualViewport.height*.84+2")
            assert view().evaluate("el=>el.getBoundingClientRect().left >= 7 && el.getBoundingClientRect().right <= innerWidth-7")
            # A captured pull tracks the finger even if it drifts sideways.
            # Reverse below the threshold so the same sheet remains editable.
            grip = view().locator(".mobile-task-grabber-area")
            x, y = point(grip)
            top = view().bounding_box()["y"]
            page.mouse.move(x, y)
            page.mouse.down()
            try:
                page.mouse.move(x, y + 24, steps=3)
                page.mouse.move(x + 112, y + 46, steps=3)
                assert view().evaluate("""(el, top) => {
                    const style = getComputedStyle(el);
                    return el.classList.contains('is-sheet-dragging') &&
                        (style.transitionProperty === 'none' || style.transitionDuration === '0s') &&
                        Math.abs(el.getBoundingClientRect().top - top - 46) < 2;
                }""", top)
                page.mouse.move(x, y + 10, steps=3)
            finally:
                page.mouse.up()
            expect(view()).to_have_css("translate", "none")
            assert abs(view().bounding_box()["y"] - top) < 2
            swipe_grip(view(),24)
            expect(view()).to_be_visible()
            expect(view()).not_to_have_class("mobile-task-view is-sheet-dragging")
            swipe_grip(view(),-90)
            expect(view()).to_be_visible()
            swipe_grip(view(),110)
            expect(view()).to_have_count(0)
            page.locator('.task-row[data-task-id="'+parent["id"]+'"]').get_by_role("button",name=parent["title"],exact=True).tap()
            expect(view()).to_be_visible()
            print("PASS mobile compact read sheet and swipe dismissal "+engine,flush=True)


            # The mobile date picker is a bounded vertical calendar, not a wide table.
            view().get_by_role("button",name="Scheduled",exact=True).tap()
            scheduled=field("schedule")
            picker=scheduled.locator('[data-calendar-kind="schedule"]')
            expect(picker).to_be_visible()
            expect(picker.locator('[data-calendar-day="2027-01-02"]')).to_have_attribute("aria-pressed","true")
            for width,height in ((320,440),(375,667),(390,844),(430,932),(844,390)):
                page.set_viewport_size({"width":width,"height":height})
                check_width()
                assert picker.evaluate("""el => {
                    const shortcuts=Array.from(el.querySelectorAll('[aria-label="Quick dates"] button'));
                    const rects=shortcuts.map(b=>b.getBoundingClientRect());
                    if (rects.length!==4 || !rects.every(r=>r.width>=44 && r.height>=44 &&
                        Math.abs(r.y-rects[0].y)<1) || shortcuts.some(b=>b.scrollWidth>b.clientWidth+1))
                        return false;
                    const scroll=el.querySelector('[data-calendar-scroll]');
                    const grids=[...el.querySelectorAll('[data-calendar-month]')];
                    const circles=[...el.querySelectorAll('[data-calendar-circle]')];
                    const outer=el.closest('.composer-fields');
                    const popover=el.closest('.quick-add-popover-schedule');
                    const hidden=node=>node && (getComputedStyle(node).scrollbarWidth==='none' ||
                        getComputedStyle(node,'::-webkit-scrollbar').display==='none');
                    return outer && getComputedStyle(outer).overflowY==='auto' &&
                      hidden(outer) && hidden(popover) && !hidden(scroll) &&
                      el.scrollWidth<=el.clientWidth+1 &&
                      scroll.scrollWidth<=scroll.clientWidth+1 &&
                      scroll.scrollHeight>scroll.clientHeight &&
                      grids.length>=2 &&
                      grids.every(g=>getComputedStyle(g).gridTemplateColumns.split(' ').length===7) &&
                      circles.every(c=>{
                        const r=c.getBoundingClientRect();
                        return r.width>0 && Math.abs(r.width-r.height)<1;
                      });
                }""")
            page.set_viewport_size({"width":390,"height":844})
            scroll=picker.locator("[data-calendar-scroll]")
            scroll.evaluate("el=>el.scrollTop=el.scrollHeight")
            assert scroll.evaluate("el=>el.scrollTop>0")
            scroll.evaluate("el=>el.scrollTop=0")
            picker.locator('[data-calendar-day="2027-01-15"]').tap()
            expect(picker.locator('[data-calendar-day="2027-01-15"]')).to_have_attribute("aria-pressed","true")
            scheduled.get_by_role("button",name="Time",exact=True).tap()
            expect(scheduled.get_by_label("Scheduled time",exact=True)).to_have_value("09:30")
            scheduled.get_by_label("Scheduled time",exact=True).fill("16:45")
            scheduled.get_by_role("button",name="Done with time",exact=True).tap()
            scheduled.get_by_role("button",name="Repeat",exact=True).tap()
            scheduled.get_by_label("Repeat rule",exact=True).fill("every 3 days")
            scheduled.get_by_role("button",name="Done with repeat",exact=True).tap()
            assert read(parent)==parent
            scheduled.get_by_role("button",name="Cancel",exact=True).tap()
            expect(view()).to_be_visible()
            assert read(parent)==parent

            view().get_by_role("button",name="Deadline",exact=True).tap()
            deadline=field("date")
            picker=deadline.locator('[data-calendar-kind="deadline"]')
            expect(picker.locator('[data-calendar-day="2027-01-03"]')).to_have_attribute("aria-pressed","true")
            expect(picker.get_by_role("button",name="Next week",exact=False)).to_be_visible()
            picker.get_by_role("button",name="No date",exact=True).tap()
            expect(picker.locator('[aria-pressed="true"]')).to_have_count(0)
            deadline.get_by_role("button",name="Cancel",exact=True).tap()
            expect(view()).to_be_visible()
            assert read(parent)==parent
            print("PASS mobile vertical calendar, circular days and isolated drafts "+engine,flush=True)

            view().get_by_role("button",name="Priority",exact=True).tap()
            priority=field("priority")
            expect(priority).to_be_visible()
            priority.get_by_role("button",name="Urgent",exact=True).tap()
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==parent["id"]) as saved:
                priority.get_by_role("button",name="Done",exact=True).tap()
            assert saved.value.request.post_data_json["data"]=={"priority":"urgent"}
            assert "title" not in saved.value.request.post_data_json
            expect(view()).to_be_visible()
            changed=read(parent)
            assert changed["data"]=={**parent["data"],"priority":"urgent"} and changed["revision"]==parent["revision"]+1
            expect(view().get_by_role("button",name="Priority",exact=True)).to_contain_text("urgent")
            print("PASS mobile isolated priority patch "+engine,flush=True)

            view().get_by_role("button",name="Edit task name",exact=True).tap()
            name=field("title")
            expect(name.get_by_role("textbox",name="Description",exact=True)).to_have_value("Preserve description")
            renamed=prefix+" renamed parent"
            name.get_by_role("textbox",name="Task name",exact=True).fill(renamed)
            page.set_viewport_size({"width":390,"height":844})
            verify_task_keyboard_geometry(page,name,name.get_by_role("textbox",name="Task name",exact=True))
            for width,height in ((390,844),(320,440)):
                page.set_viewport_size({"width":width,"height":height})
                assert_compact_footer(name,"Save")
                check_width()
            page.set_viewport_size({"width":390,"height":844})
            name.get_by_role("button",name="Save",exact=True).tap()
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_have_text(renamed)
            assert read(parent)["data"]==changed["data"]
            view().get_by_role("button",name="Edit description",exact=True).tap()
            description=field("description")
            description.get_by_placeholder("Add details").fill("Unsaved replacement")
            description.get_by_role("button",name="Cancel",exact=True).tap()
            expect(view().get_by_role("button",name="Edit description",exact=True)).to_contain_text("Preserve description")
            assert read(parent)["data"]["description"]=="Preserve description"
            print("PASS mobile title edit and cancelled description "+engine,flush=True)

            view().get_by_role("button",name="Edit task name",exact=True).tap()
            name=field("title")
            name.get_by_role("textbox",name="Task name",exact=True).fill("Discarded swipe edit")
            swipe_grip(name,110)
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_have_text(renamed)
            assert read(parent)["title"]==renamed


            expect(view().locator(".mobile-task-view-header .ui-spinner")).to_have_count(0)
            view().get_by_role("button",name="Add subtask",exact=True).tap()
            form=page.get_by_role("dialog",name="Create task",exact=True)
            expect(form).to_be_visible()
            title=form.get_by_role("textbox",name="Task name",exact=True)
            child_title=prefix+" new child"
            title.fill(child_title)
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/create") and r.request.post_data_json.get("title")==child_title) as made:
                form.get_by_role("button",name="Add task",exact=True).tap()
            made_child=made.value.json()["record"]
            assert made_child["data"]["parent_id"]==parent["id"]
            assert made_child["project_id"]==project["id"] and made_child["data"]["section_id"]==section["id"]
            assert not made_child["data"].get("due_date") and not made_child["data"].get("scheduled_at")
            expect(view().get_by_role("button",name=child_title,exact=True)).to_be_visible()
            view().get_by_role("button",name=child_title,exact=True).tap()
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_have_text(child_title)
            expect(view().get_by_role("button",name="Add subtask",exact=True)).to_be_visible()
            expect(view().locator(".mobile-subtasks-heading")).to_have_count(0)
            view().get_by_role("button",name="Back to parent task",exact=True).tap()
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_have_text(renamed)
            expect(view().get_by_role("button",name="Complete "+child_title,exact=True)).to_be_visible()
            view().get_by_role("button",name="Complete "+child_title,exact=True).tap()
            expect(view().get_by_role("button",name="Reopen "+child_title,exact=True)).to_be_visible(timeout=15000)
            assert read(made_child)["data"]["status"] in ("done","completed")
            heading = view().locator(".mobile-subtasks-heading").bounding_box()
            hide = view().get_by_role("button",name="Hide completed",exact=True)
            toggle = hide.bounding_box()
            assert toggle["height"] >= 44 and abs(toggle["y"] - heading["y"]) <= 3
            assert toggle["x"] >= heading["x"] + heading["width"] - 1
            hide.tap()
            expect(view().get_by_role("button",name=child_title,exact=True)).to_have_count(0)
            view().get_by_role("button",name="Show completed",exact=True).tap()
            expect(view().get_by_role("button",name=child_title,exact=True)).to_be_visible()
            view().get_by_role("button",name="Close task",exact=True).tap()
            expect(view()).to_have_count(0)
            print("PASS mobile subtask creation, navigation and completion "+engine,flush=True)

            # Section editing remains compact and a cancelled swipe does not write.
            lane=page.locator('.task-section[data-section-key="'+section["id"]+'"]')
            trigger=lane.get_by_role("combobox",name="Actions for section "+section["title"],exact=True)
            sheet=page.get_by_role("dialog",name="Rename section",exact=True)
            for dismiss in ("swipe", "cancel", "escape", "backdrop"):
                trigger.select_option(label="Rename section")
                expect(sheet).to_be_visible()
                name=sheet.get_by_role("textbox",name="Section name",exact=True)
                expect(name).to_have_value(section["title"])
                expect(name).to_be_focused()
                assert sheet.evaluate("el=>el.getBoundingClientRect().height < visualViewport.height*.7")
                name.fill("Discarded section rename")
                if dismiss=="swipe":
                    swipe_grip(sheet,110)
                elif dismiss=="cancel":
                    sheet.get_by_role("button",name="Cancel",exact=True).tap()
                elif dismiss=="escape":
                    page.keyboard.press("Escape")
                else:
                    page.locator(".section-sheet-backdrop").tap(position={"x": 4, "y": 4})
                expect(sheet).to_have_count(0)
                expect(trigger).to_be_focused()
                expect(trigger).to_have_value("")
                assert page.evaluate("!document.querySelector('.app-shell > main').inert")
                assert read(section)==section
            expect(page.locator(".add-section-inline")).to_have_count(0)
            add_section=page.locator(".header").get_by_role("combobox",name="Project options",exact=True)
            add_section.select_option(label="Add section")
            create_section=page.get_by_role("dialog",name="Create section",exact=True)
            expect(create_section.get_by_role("textbox",name="Section name",exact=True)).to_be_focused()
            create_section.get_by_role("button",name="Cancel",exact=True).tap()
            expect(create_section).to_have_count(0)
            expect(add_section).to_be_focused()
            print("PASS mobile compact section editor "+engine,flush=True)

            # A section add uses the same compact sheet, preserving the section.
            lane=page.locator('.task-section[data-section-key="'+section["id"]+'"]')
            expect(lane).to_be_visible()
            lane.get_by_role("button",name="Add task",exact=True).tap()
            form=page.get_by_role("dialog",name="Create task",exact=True)
            expect(form).to_be_visible()
            tools=form.locator(".quick-add-toolbar")
            expect(tools).to_be_visible()
            expect(form.get_by_role("button",name="More properties",exact=True)).to_have_count(0)
            for option in ("Deadline","Scheduled","Duration","Priority","Project","Section","Status","Labels","Repeat"):
                expect(tools.get_by_role("button",name=option,exact=True)).to_be_visible()
            expect(form.get_by_role("button",name="Add task",exact=True)).to_be_disabled()
            for width,height in ((390,844),(320,640),(320,440)):
                page.set_viewport_size({"width":width,"height":height})
                assert tools.evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    const buttons=[...el.querySelectorAll('.quick-add-tool')];
                    if (buttons.some((b,i)=>i>0 && b.getBoundingClientRect().left<=buttons[i-1].getBoundingClientRect().left)) return false;
                    const form=el.closest('form');
                    const plus=form.querySelector('.description-switch').getBoundingClientRect();
                    const send=form.querySelector('[type=submit]').getBoundingClientRect();
                    return el.scrollWidth>el.clientWidth && getComputedStyle(el).overflowX==='auto' &&
                      plus.width>=44 && plus.height>=44 && plus.right<=r.left && r.right<=send.left &&
                      buttons.every(b=>{
                        const t=b.getBoundingClientRect();
                        return t.width<=r.width+1 && t.height>=44 &&
                          Math.abs(t.top-send.top)<=1 && Math.abs(t.top-plus.top)<=1;
                      }) && new Set(buttons.map(b=>b.getBoundingClientRect().top)).size===1;
                }""")
                assert_compact_footer(form,"Add task",project["title"])
                check_width()
            page.set_viewport_size({"width":390,"height":844})
            print("PASS compact mobile task footer in create and edit "+engine,flush=True)
            toolbar_layout = """el=>[...el.querySelectorAll('.quick-add-tool')].map(button=>{
                const rect=button.getBoundingClientRect();
                return [rect.left,rect.top-el.getBoundingClientRect().top,rect.width,rect.height];
            })"""
            before_keyboard=tools.evaluate(toolbar_layout)
            with viewport_geometry(page) as viewport:
                viewport(285,14)
                expect(form).to_have_attribute("data-viewport-occluded","")
                assert tools.evaluate(toolbar_layout)==before_keyboard
                assert tools.evaluate("el=>el.scrollWidth>el.clientWidth")
                repeat=tools.get_by_role("button",name="Repeat",exact=True)
                repeat.scroll_into_view_if_needed()
                expect(repeat).to_be_in_viewport(ratio=0.95)
                expect(form.get_by_role("button",name="Add task",exact=True)).to_be_in_viewport()
            expect(form).not_to_have_attribute("data-viewport-occluded","")
            assert tools.evaluate("el=>el.scrollWidth>el.clientWidth && el.scrollLeft>0")
            for option in ("Scheduled","Priority","Labels","Deadline","Project","Section","Status","Repeat"):
                target=tools.get_by_role("button", name=option, exact=True)
                target.scroll_into_view_if_needed()
                expect(target).to_be_in_viewport(ratio=0.95)
            # Open an advanced property before typing anything and return to the draft.
            tools.get_by_role("button",name="Status",exact=True).tap()
            status_panel=form.get_by_role("group",name="Status",exact=True)
            expect(status_panel).to_be_visible()
            status_panel.get_by_role("button",name="Close Status options",exact=True).tap()
            expect(tools).to_be_visible()
            expect(form.locator("#task-editor-title")).to_have_value("")
            quick_title=prefix+" compact creation"
            title=form.locator("#task-editor-title")
            verify_title_caret(page,form,mobile=True)
            raw_title=quick_title+" 2027-01-15 16:30 {2027-01-20} p2 %smart на 45 минут"
            title.fill(raw_title)
            expect(form.locator(".quick-add-highlight mark")).to_have_count(5)
            expect(form.locator(".quick-add-toolbar")).to_be_visible()
            # Reject and restore a single date without rewriting the raw title.
            form.get_by_role("button",name="Keep 2027-01-15 16:30 as text",exact=True).tap()
            expect(form.locator(".quick-add-highlight mark")).to_have_count(4)
            form.get_by_role("button",name="Use 2027-01-15 16:30 as schedule",exact=True).tap()
            expect(form.locator(".quick-add-highlight mark")).to_have_count(5)
            expect(title).to_have_value(raw_title)
            # Changing a date in the picker and cancelling must leave the raw
            # title and its accepted natural-language tokens untouched.
            tools.get_by_role("button",name="Scheduled",exact=True).tap()
            temporal_panel=form.get_by_role("group",name="Scheduled",exact=True)
            expect(temporal_panel.locator('[data-calendar-day="2027-01-02"]')).to_be_attached()
            occupied=temporal_panel.locator('[data-calendar-day="2027-01-02"]')
            assert int(occupied.get_attribute("data-calendar-task-count")) >= 1
            expect(occupied).to_have_attribute("aria-pressed","false")
            assert_calendar_dot(occupied)
            occupied.tap()
            expect(occupied).to_have_attribute("aria-pressed","true")
            for width,height in ((320,440),(375,667),(390,844),(430,932),(844,390)):
                page.set_viewport_size({"width":width,"height":height})
                check_width()
                assert_calendar_dot(occupied)
            page.set_viewport_size({"width":390,"height":844})
            temporal_panel.locator('[data-calendar-day="2027-01-16"]').tap()
            expect(occupied).to_have_attribute("aria-pressed","false")
            assert_calendar_dot(occupied)
            print("PASS calendar load marker inside selected circle "+engine,flush=True)
            temporal_panel.get_by_role("button",name="Cancel",exact=True).tap()
            expect(temporal_panel).to_have_count(0)
            expect(title).to_have_value(raw_title)
            expect(form.locator(".quick-add-highlight mark")).to_have_count(5)
            form.get_by_role("button",name="Description",exact=True).tap()
            description=form.get_by_role("textbox",name="Description",exact=True)
            expect(description).to_be_focused()
            description.fill("Quick add description")
            form.get_by_role("button",name="Hide description",exact=True).tap()
            expect(title).to_be_focused()
            form.get_by_role("button",name="Description",exact=True).tap()
            expect(description).to_have_value("Quick add description")
            form.get_by_role("button",name="Project",exact=True).tap()
            project_panel=form.get_by_role("group",name="Project",exact=True)
            expect(project_panel).to_be_visible()
            project_panel.get_by_role("textbox",name="Search project",exact=True).fill(project["title"])
            expect(project_panel.get_by_role("option",name=project["title"],exact=True)).to_have_attribute("aria-selected","true")
            # Searching must not implicitly submit the form.
            project_panel.get_by_role("textbox",name="Search project",exact=True).press("Enter")
            expect(project_panel).to_be_visible()
            page.set_viewport_size({"width":844,"height":390})
            expect(project_panel).to_be_visible()
            expect(title).to_have_value(raw_title)
            page.set_viewport_size({"width":390,"height":844})
            project_panel.get_by_role("button",name="Close Project options",exact=True).tap()
            expect(form.get_by_role("textbox",name="Description",exact=True)).to_have_value("Quick add description")
            form.get_by_role("button",name="Priority",exact=True).tap()
            form.get_by_role("group",name="Priority",exact=True).get_by_role("button",name="High",exact=True).tap()
            expect(form.get_by_role("button",name="Priority",exact=True)).to_be_visible()
            check_width()

            # Simulate a committed creation whose response is lost, then exact replay.
            requests=[]
            def lose(route):
                args=route.request.post_data_json
                if args.get("title")!=quick_title:
                    route.continue_()
                    return
                requests.append(args)
                if len(requests)==1:
                    assert route.fetch().json()["status"]=="ok"
                    route.fulfill(status=200,json={"unexpected":True})
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/create",lose)
            form.get_by_role("button",name="Add task",exact=True).tap()
            retry=form.get_by_role("button",name="Retry request",exact=True)
            expect(retry).to_be_visible()
            expect(title).to_be_disabled()
            page.set_viewport_size({"width":320,"height":440})
            assert_compact_footer(form,"Retry request",project["title"])
            check_width()
            page.set_viewport_size({"width":390,"height":844})
            retry.tap()
            expect(form).to_have_count(0)
            page.unroute("**/api/lifeos/v1/create",lose)
            assert len(requests)==2 and requests[0]==requests[1]
            rows=[row for row in core("list",{"kind":"Task","query":quick_title,"full":True,"limit":50})["items"] if row["title"]==quick_title]
            assert len(rows)==1 and rows[0]["revision"]==1
            assert rows[0]["project_id"]==project["id"] and rows[0]["data"]["section_id"]==section["id"]
            assert rows[0]["data"]["priority"]=="high" and rows[0]["data"]["description"]=="Quick add description"
            assert rows[0]["data"]["scheduled_at"]=="2027-01-15T16:30:00.000Z"
            assert rows[0]["data"]["scheduled_has_time"] is True and rows[0]["data"]["due_date"]=="2027-01-20"
            assert rows[0]["data"]["labels"]=="smart" and rows[0]["data"]["estimate_minutes"]==45
            assert page.evaluate("!document.querySelector('.app-shell > main').inert")
            assert not errors,errors
            print("PASS mobile compact creation, rotation, scope and exact replay "+engine,flush=True)

            # A date and a label create distinct lines; multi-line titles grow
            # naturally without moving the completion circle. Source text
            # stays on the last metadata line even when it must be truncated.
            date_only=create("Task","dated",{"due_date":"2000-01-03","section_id":section["id"]},project_id=project["id"])
            tagged=create("Task","tagged",{"due_date":"2000-01-03","labels":"next action","section_id":section["id"]},project_id=project["id"])
            long_task=create("Task","a very long task title that wraps naturally onto multiple lines on a compact mobile screen",{"due_date":"2000-01-03"},project_id=project["id"])
            page.goto(url+"/lifeos#today")
            expect(page.locator(".today-page")).to_be_visible()
            def today_row(record):
                return page.locator('.today-page .task-row[data-task-id="'+record["id"]+'"]')
            for width in (390,320):
                page.set_viewport_size({"width":width,"height":844})
                for task_record in (date_only,tagged,long_task):
                    task_row=today_row(task_record)
                    expect(task_row.locator(".task-meta-destination-name")).to_contain_text(project["title"])
                    expect(task_row.get_by_role("button",name=task_record["title"],exact=True)).to_be_visible()
                    assert task_row.evaluate("""el => {
                        const name=el.querySelector('.task-row-name').getBoundingClientRect();
                        const circle=el.querySelector('.task-row-circle').getBoundingClientRect();
                        const source=el.querySelector('.task-meta-destination').getBoundingClientRect();
                        const last=el.querySelector('.task-meta-line:last-child').getBoundingClientRect();
                        const title=el.querySelector('.task-row-title').getBoundingClientRect();
                        return Math.abs(circle.top+circle.height/2-name.top-10.5)<=2 &&
                            source.top>=last.top-1 && source.right<=title.right+1 &&
                            el.scrollWidth<=el.clientWidth+1;
                    }""")
                expect(today_row(date_only).locator(".task-meta-line")).to_have_count(1)
                expect(today_row(tagged).locator(".task-meta-line")).to_have_count(2)
                assert today_row(tagged).locator(".task-row-meta").evaluate("el => el.getBoundingClientRect().height") > today_row(date_only).locator(".task-row-meta").evaluate("el => el.getBoundingClientRect().height")
                assert today_row(long_task).locator(".task-row-name").evaluate("el => el.getBoundingClientRect().height")>=42
                check_width()
            page.set_viewport_size({"width":390,"height":844})
            today_row(tagged).scroll_into_view_if_needed()
            page.screenshot(path=str(output/("task-row-today-"+engine+".png")))
            # At desktop widths the metadata groups use a single wrapping line.
            # Test actual rectangles, not merely the CSS display value.
            for width in (1440,1024,768):
                page.set_viewport_size({"width":width,"height":844})
                expect(today_row(tagged).locator(".task-row-meta")).to_have_css("display","flex")
                assert today_row(tagged).evaluate("""el => {
                    const date=el.querySelector('.task-row-date').getBoundingClientRect();
                    const label=el.querySelector('.task-row-label').getBoundingClientRect();
                    const source=el.querySelector('.task-meta-destination').getBoundingClientRect();
                    const meta=el.querySelector('.task-row-meta').getBoundingClientRect();
                    return Math.abs(date.top-label.top)<=1 &&
                        label.left>=date.right &&
                        source.right<=meta.right+1 &&
                        el.scrollWidth<=el.clientWidth+1;
                }""")
                expect(today_row(tagged).locator(".task-meta-destination")).to_have_count(1)
            page.set_viewport_size({"width":1440,"height":844})
            today_row(tagged).scroll_into_view_if_needed()
            page.screenshot(path=str(output/("task-row-desktop-"+engine+".png")))
            assert not errors,errors
            print("PASS mobile Todoist-style task geometry and source labels "+engine,flush=True)

            page.set_viewport_size({"width":390,"height":844})
            page.goto(url+"/lifeos#project:"+project["id"])
            lane=page.locator('.task-section[data-section-key="'+section["id"]+'"]')
            expect(lane).to_be_visible()
            lane.get_by_role("button",name="Add task",exact=True).tap()
            form=page.get_by_role("dialog",name="Create task",exact=True)
            recurring_title=prefix+" cadence"
            title=form.get_by_role("textbox",name="Task name",exact=True)
            raw=recurring_title+" каждый пн и пт с 2090-01-01 {2090-02-01}"
            title.fill(raw)
            expect(form.locator(".quick-add-highlight mark")).to_have_count(2)
            form.get_by_role("button",name="Keep каждый пн и пт с 2090-01-01 as text",exact=True).tap()
            expect(form.locator(".quick-add-highlight mark")).to_have_count(1)
            form.get_by_role("button",name="Use каждый пн и пт с 2090-01-01 as recurrence",exact=True).tap()
            expect(form.locator(".quick-add-highlight mark")).to_have_count(2)
            expect(title).to_have_value(raw)
            form.get_by_role("button",name="Add task",exact=True).tap()
            expect(form).to_have_count(0)
            rows=core("list",{"kind":"Task","query":recurring_title,"full":True,"limit":50})["items"]
            assert len(rows)==1 and rows[0]["title"]==recurring_title,rows
            original=rows[0]
            assert original["project_id"]==project["id"] and original["data"]["section_id"]==section["id"]
            assert original["data"]["recurrence"]["weekdays"]==[1,5]
            assert original["data"]["due_date"]=="2090-02-01"
            recurrent_row=page.locator('.task-row[data-task-id="'+original["id"]+'"]')
            expect(recurrent_row.locator(".task-row-repeat")).to_contain_text("Every Mon, Fri")
            recurrent_row.get_by_role("button",name="Complete "+recurring_title,exact=True).tap()
            undo=page.get_by_title("Undo completion of "+recurring_title,exact=True)
            expect(undo).to_be_visible()
            quick=page.get_by_role("button",name="Quick add task",exact=True)
            expect(quick).to_be_in_viewport()
            assert quick.evaluate("""button=>{
              const a=button.getBoundingClientRect(),b=document.querySelector('.notice').getBoundingClientRect();
              const undo=document.querySelector('.notice button[title^="Undo completion"]');
              const r=undo.getBoundingClientRect();
              return a.left-b.right>=12 && b.left>=0 && a.right<=innerWidth &&
                r.width>=44 && r.height>=44 && undo.contains(document.elementFromPoint(
                  r.left+r.width/2,r.top+r.height/2));
            }""")
            expect(recurrent_row).to_have_count(0)
            rows=core("list",{"kind":"Task","query":recurring_title,"full":True,"limit":50})["items"]
            assert len(rows)==2,rows
            successor=next(item for item in rows if item["id"]!=original["id"])
            assert successor["data"]["scheduled_at"]>original["data"]["scheduled_at"]
            assert successor["data"]["due_date"]=="2090-02-01"
            with page.expect_response(lambda r:r.url.endswith("/restore_tree") and r.request.post_data_json.get("id")==original["id"]) as restored:
                undo.tap()
            assert restored.value.json()["status"]=="ok"
            expect(recurrent_row).to_be_visible()
            expect(page.locator('.task-row[data-task-id="'+successor["id"]+'"]')).to_have_count(0)
            assert read(original)["data"]["status"]=="todo" and read(successor)["archived_at"]
            recurrent_row.get_by_role("button",name=recurring_title,exact=True).tap()
            view().get_by_role("button",name="Scheduled",exact=True).tap()
            schedule=field("schedule")
            natural=schedule.get_by_role("textbox",name="Schedule from text",exact=True)
            natural.fill("каждое 15 число с 2090-01-01")
            with page.expect_response(lambda r:r.url.endswith("/api/lifeos/v1/update") and r.request.post_data_json.get("id")==original["id"]) as saved:
                schedule.get_by_role("button",name="Done",exact=True).tap()
            assert saved.value.json()["status"]=="ok"
            expect(view()).to_be_visible()
            changed_rule=read(original)
            assert changed_rule["data"]["recurrence"]["monthDays"]==[15]
            assert changed_rule["data"]["scheduled_at"]=="2090-01-15T12:00:00.000Z"
            assert changed_rule["data"]["due_date"]=="2090-02-01"
            view().get_by_role("button",name="Close task",exact=True).tap()
            expect(view()).to_have_count(0)
            assert not errors,errors
            print("PASS mobile structured recurrence recognition, completion, undo and date field "+engine,flush=True)

            lane.get_by_role("button",name="Add task",exact=True).tap()
            form=page.get_by_role("dialog",name="Create task",exact=True)
            marker=prefix+" extended"
            long_title=marker+" "+"Длинно"*200
            textarea=form.get_by_role("textbox",name="Task name",exact=True)
            textarea.fill(long_title)
            expect(textarea).to_have_value(long_title)
            for width in (320,390):
                page.set_viewport_size({"width":width,"height":640})
                assert textarea.evaluate("el=>el.maxLength===-1 && el.scrollHeight>el.clientHeight && el.clientHeight<=160")
                assert form.get_by_role("button",name="Add task",exact=True).evaluate("el=>el.getBoundingClientRect().bottom<=innerHeight+1")
                check_width()
            if engine=="webkit":
                # Rotate before WebKit delivers the next viewport callback.
                previous=page.viewport_size
                page.evaluate("""() => {
                  const delay=event=>event.stopImmediatePropagation();
                  window.__resumeTaskResize=()=>{
                    for(const target of [window,visualViewport]){
                      target.removeEventListener('resize',delay,true);
                      target.removeEventListener('scroll',delay,true);
                      target.dispatchEvent(new Event('resize'));
                    }
                    delete window.__resumeTaskResize;
                  };
                  for(const target of [window,visualViewport]){
                    target.addEventListener('resize',delay,true);
                    target.addEventListener('scroll',delay,true);
                  }
                }""")
                try:
                    page.set_viewport_size({"width":568,"height":320})
                    assert form.evaluate("""el=>{
                      const panel=el.getBoundingClientRect();
                      const submit=el.querySelector('button[type=submit]').getBoundingClientRect();
                      return panel.top>=0 && submit.top>=0 && submit.bottom<=innerHeight+1;
                    }""")
                finally:
                    page.set_viewport_size(previous)
                    page.evaluate("window.__resumeTaskResize()")
                expect(textarea).to_have_value(long_title)
                print("PASS quick add stays visible before delayed WebKit resize",flush=True)
            textarea.evaluate("el=>{el.scrollTop=el.scrollHeight;}")
            page.wait_for_function("""() => {const t=document.querySelector('.quick-add-title-wrap textarea'), h=document.querySelector('.quick-add-highlight');return t&&h&&t.scrollTop>0&&Math.abs(t.scrollTop-h.scrollTop)<3;}""")
            form.get_by_role("button",name="Add task",exact=True).tap()
            expect(form).to_have_count(0)
            long_record=next(item for item in core("list",{"kind":"Task","query":marker,"full":True})["items"] if item["title"]==long_title)
            long_row=page.locator('.task-row[data-task-id="'+long_record["id"]+'"]')
            expect(long_row.locator(".task-row-name")).to_have_text(long_title)
            long_row.locator(".task-row-title").tap()
            view().get_by_role("button",name="Edit task name",exact=True).tap()
            name=field("title")
            renamed=long_title+" Завершение"
            name.get_by_role("textbox",name="Task name",exact=True).fill(renamed)
            name.get_by_role("button",name="Save",exact=True).tap()
            expect(view().get_by_role("button",name="Edit task name",exact=True)).to_have_text(renamed)
            assert read(long_record)["title"]==renamed
            view().get_by_role("button",name="Close task",exact=True).tap()
            page.reload()
            expect(long_row.locator(".task-row-name")).to_have_text(renamed)
            check_width()
            print("PASS mobile long title create, edit, scroll and reload "+engine,flush=True)
        except Exception:
            failures.append(engine)
            traceback.print_exc()
            # Preserve the original failure and run the other engine as well.
            try:
                page.screenshot(path=str(output/("mobile-task-"+engine+"-failure.png")))
                diagnostics = page.evaluate("() => window.__mobileTaskDiagnostics?.() || null")
                report = {"engine": engine, "errors": errors, "diagnostics": diagnostics}
                (output/("mobile-task-"+engine+"-events.json")).write_text(
                    json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                print(json.dumps(report, ensure_ascii=False), flush=True)
            finally:
                context.tracing.stop(path=str(output/("mobile-task-"+engine+"-trace.zip")))
        else:
            context.tracing.stop()
        finally:
            context.close()
            browser.close()
    assert not failures, failures
