"""List and notification acceptance against a private, disposable local fixture."""

import sys
from week_agenda_acceptance import toggle_unscheduled
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1]


def check_push(browser):
    # Simulate the external push provider only. Keep real browser permission,
    # worker activation, delivery event and notification handling.
    context = browser.new_context(permissions=["notifications"])
    page = context.new_page()

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    state = {"registered": False, "writes": 0, "running": True}

    def provider(route):
        op = route.request.url.split("/")[-1]
        args = route.request.post_data_json
        if op != "reminder_status" or "endpoint" in args:
            assert args["endpoint"] == "https://web.push.apple.com/synthetic-subscription"
        if op == "reminder_subscribe":
            state["registered"] = True
            state["writes"] += 1
            route.abort()
            return
        if op == "reminder_unsubscribe":
            state["registered"] = False
            route.abort()
            return
        route.fulfill(
            json={
                "status": "ok",
                "now": 1800000000,
                "registered": state["registered"] and "endpoint" in args,
                "publicKey": "BA" + "A" * 85 if state["running"] else None,
            }
        )

    page.route("**/api/lifeos/v1/reminder_*", provider)
    page.add_init_script("""(() => {
        let subscribed = false;
        const subscription = {
            endpoint:'https://web.push.apple.com/synthetic-subscription',
            unsubscribe:async()=>{subscribed=false; return true;}
        };
        PushManager.prototype.subscribe = async function(options) {
            if(!options.userVisibleOnly || !navigator.userActivation.isActive) throw Error();
            subscribed=true;
            return subscription;
        };
        PushManager.prototype.getSubscription = async function() { return subscribed ? subscription:null; };
    })()""")
    page.goto(url + "/lifeos/#reminders")
    button("Enable notifications").click()
    expect(button("Disable notifications")).to_be_enabled()
    assert state["registered"] and state["writes"] == 1
    state["running"] = False
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.get_by_text("Background delivery is offline.", exact=False)).to_be_visible()
    button("Disable notifications").click()
    expect(button("Enable notifications")).to_be_enabled()
    expect(page.get_by_text("Timed reminders work while LifeOS is open.")).to_be_visible()
    assert not state["registered"]
    print("PASS push subscription lost response recovery, revocation")
    # Keep an inert same-origin resource for test instrumentation only.
    probe = context.new_page()
    probe.goto(url + "/lifeos/manifest.webmanifest")
    cdp = context.new_cdp_session(probe)
    registrations = {}

    def track(event):
        for reg in event["registrations"]:
            registrations[reg["scopeURL"]] = reg["registrationId"]

    cdp.on("ServiceWorker.workerRegistrationUpdated", track)
    cdp.send("ServiceWorker.enable")
    page.close()
    for _ in range(50):
        if registrations:
            break
        probe.wait_for_timeout(100)
    cdp.send(
        "ServiceWorker.deliverPushMessage",
        {"origin": url, "registrationId": registrations[url + "/lifeos/"], "data": ""},
    )
    probe.wait_for_function(
        """async () => {
        const reg=await navigator.serviceWorker.getRegistration('/lifeos/');
        const alerts=await reg?.getNotifications({tag:'lifeos-reminders'});
        return alerts?.length===1 && alerts[0].title==='LifeOS' && alerts[0].body==='A scheduled reminder is due.';
    }""",
        timeout=5500,
    )
    print("PASS injected Chromium push event with app closed")
    context.close()


def check_saved_filter_layout(page, *, mobile):
    panel = page.locator(".filters-page")
    selectors = panel.locator(".parameter-strip select")
    expect(selectors).to_have_count(6)
    assert selectors.evaluate_all("""controls => controls.every(control => {
        const rect=control.getBoundingClientRect();
        const text=control.closest('label').querySelector('span span');
        return rect.height>=44 && rect.width>=44 && text.scrollWidth<=text.clientWidth+1 &&
            document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2)===control;
    })""")
    project = panel.get_by_label("Project", exact=True)
    project.select_option("no-project")
    name = "a" * 80
    toggle=panel.get_by_role("button", name="Save current filter", exact=True)
    name_field=panel.get_by_label("Filter name", exact=True)
    expect(name_field).to_have_count(0)
    toggle.click()
    expect(name_field).to_be_focused()
    name_field.fill("Unsaved")
    name_field.press("Escape")
    expect(toggle).to_be_focused()
    expect(name_field).to_have_count(0)
    toggle.click()
    expect(name_field).to_have_value("")
    name_field.fill(name)
    panel.get_by_role("button", name="Save filter", exact=True).click()
    panel.get_by_role("button", name="Pin " + name, exact=True).click()
    panel.get_by_label("Sort tasks", exact=True).select_option("title")
    expect(panel.get_by_role("button", name="Update criteria for " + name)).to_be_visible()
    title = panel.get_by_role("button", name=name, exact=True)
    expect(title).to_be_visible()
    assert title.bounding_box()["height"] <= 64
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if not mobile:
        assert page.locator(".sidebar").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.reload()
    panel.get_by_role("button", name=name, exact=True).click()
    expect(project).to_have_value("no-project")


def check_calendar_add(page):
    page.goto(url + "/lifeos/#calendar")
    calendar=page.locator(".calendar-view")
    def button(name):
        return calendar.get_by_role("button", name=name, exact=True)
    expect(button("Quick add event")).to_be_visible()
    day=calendar.locator(".month-day:not(.current):not(.outside) .calendar-day-select").nth(6)
    key=day.locator("time").get_attribute("datetime")
    day.tap()
    button("Events").tap()
    for layer,action,field in (("Deadlines","deadline","due_date"), ("Scheduled","task","scheduled_at")):
        button(layer).tap()
        button("Quick add "+action).tap()
        dialog=page.get_by_role("dialog",name="Create task")
        title="Calendar "+action+" check"
        dialog.get_by_role("textbox",name="Task name").fill(title)
        with page.expect_response(lambda r:r.url.endswith("/create") and r.request.post_data_json.get("title")==title) as delivery:
            dialog.get_by_role("button",name="Add task",exact=True).tap()
        data=delivery.value.json()["record"]["data"]
        assert data[field][:10]==key
        assert not data.get("scheduled_at" if field=="due_date" else "due_date")
        assert not data.get("scheduled_has_time")
        expect(dialog).to_have_count(0)
        expect(button("Events")).to_have_attribute("aria-pressed","false")
        button(layer).tap()
    print("PASS calendar quick add uses selected date and visible layer",flush=True)


def check_mobile_lists(pw):
    browser = pw.webkit.launch(headless=True)
    page = browser.new_page(**pw.devices["iPhone 13"])
    errors = []
    created_areas = []

    def observe(request):
        if request.url.endswith("/create"):
            args = request.post_data_json
            if args.get("kind") == "Area":
                created_areas.append(args["title"])

    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", observe)
    try:
        page.goto(url + "/lifeos/")
        nav = page.locator(".mobile-nav")
        expect(nav.locator(".mobile-add, select")).to_have_count(0)
        expect(nav.locator("button small")).to_have_text(["Inbox", "Week", "Today", "Favorites", "Browse"])
        nav.get_by_role("button", name="Favorites", exact=True).tap()
        expect(page.locator("main h1")).to_have_text("Favorites")
        page.reload()
        page.locator("main").get_by_role("button", name="Synthetic project", exact=True).tap()
        expect(page.locator(".project-view")).to_be_visible()
        for name in ["Shopping list", "Reminders"]:
            nav.get_by_role("button", name="Browse", exact=True).tap()
            page.locator("main").get_by_role("button", name=name, exact=True).tap()
            expect(page.locator(".task-list-view")).to_be_visible()
            assert name not in created_areas
            for index in (1, 2):
                title = f"Mobile {name} {index}"
                if index == 1:
                    page.get_by_role("button", name="Quick add task", exact=True).tap()
                else:
                    page.locator(".header").get_by_role("combobox",name="Area options").select_option(label="Add record")
                    page.get_by_role("dialog",name="Add record").get_by_text("Task",exact=True).tap()
                sheet = page.get_by_role("dialog", name="Create task")
                sheet.get_by_role("textbox", name="Task name").fill(title)
                expect(sheet).to_contain_text(name)
                sheet.get_by_role("button", name="Add task", exact=True).tap()
                expect(sheet).to_have_count(0)
                expect(page.get_by_text(title, exact=True)).to_be_visible()
                page.reload()
                expect(page.get_by_text(title, exact=True)).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert created_areas.count(name) == 1
        check_calendar_add(page)
        page.goto(url + "/lifeos/#tasks")
        check_saved_filter_layout(page, mobile=True)
        assert not errors, errors
        print("PASS mobile WebKit lists, native quick add, reload, single Area write")
    finally:
        browser.close()


with sync_playwright() as pw:
    if "--webkit" in sys.argv:
        check_mobile_lists(pw)
        sys.exit(0)
    browser = pw.chromium.launch(headless=True)
    context = browser.new_context(
        permissions=["notifications"], viewport={"width": 1360, "height": 900}
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    sidebar = page.locator(".sidebar")

    def visit(name):
        sidebar.get_by_role("button", name=name, exact=True).click()
        expect(page.locator("main h1")).to_have_text(name)

    try:
        page.goto(url + "/lifeos")
        expect(page.locator(".overview-greeting")).to_be_visible()
        expect(page.get_by_text("Open Today", exact=False)).to_have_count(0)
        expect(page.get_by_text("Customize Overview", exact=True)).to_have_count(0)
        button("Overview options").click()
        expect(button("Customize Overview")).to_have_count(0)
        expect(button("Add record")).to_be_visible()
        page.keyboard.press("Escape")
        expect(button("Add record")).to_have_count(0)

        held = []

        def intercept(route):
            if route.request.post_data_json.get("kind") == "Task":
                held.append(route)
            else:
                route.continue_()

        visit("Today")
        expect(page.locator(".today-page")).to_be_visible()
        expect(button("Page options")).not_to_have_attribute("aria-busy","true")
        page.route("**/api/lifeos/v1/list", intercept)
        visit("Week")
        expect(page.locator(".week-view")).to_be_visible()
        expect(page.get_by_text("Synthetic root task", exact=True).first).to_be_visible()
        expect(button("Page options")).to_have_attribute("aria-busy","true")
        assert len(held) == 1
        held.pop().continue_()
        page.unroute("**/api/lifeos/v1/list", intercept)
        expect(button("Page options")).not_to_have_attribute("aria-busy","true")

        for label, item, group in [
            ("Reminders", "Water plants", "Evening"),
            ("Shopping list", "Oats", "Breakfast"),
        ]:
            visit(label)
            expect(page.locator(".task-list-view")).to_be_visible()
            if label == "Reminders":
                # Device time can be ahead of the scheduler. Restore the clock
                # after enrollment so later task edits use normal timestamps.
                page.evaluate("window.realNow = Date.now; Date.now = () => realNow() + 3600000")
                button("Enable notifications").click()
                expect(button("Disable notifications")).to_be_visible()
                assert page.evaluate("""() => {
                  Date.now = realNow;
                  const last = Number(localStorage.getItem('lifeos.reminders.v1.last'));
                  return Math.abs(Date.now()/1000 - last) < 30;
                }"""), "A fast device clock would suppress upcoming reminders"
                page.wait_for_function(
                    "async () => !!(await navigator.serviceWorker.getRegistration('/lifeos/'))?.active"
                )
            else:
                expect(page.get_by_text("Water plants", exact=True)).to_have_count(0)
                expect(page.get_by_text("Evening", exact=True)).to_have_count(0)
            button("Area options").click()
            button("Add section").click()
            field = page.get_by_role("textbox", name="Section name")
            field.fill(group)
            field.press("Enter")
            expect(page.get_by_text(group, exact=True).first).to_be_visible()
            page.locator(".task-list-view").get_by_text("Add task", exact=True).last.click()
            field = page.get_by_role("textbox", name="Task name")
            field.fill(item)
            field.press("Enter")
            expect(page.get_by_text(item, exact=True)).to_be_visible()
            page.keyboard.press("Escape")
            page.reload()
            expect(page.get_by_text(item, exact=True)).to_be_visible()
        visit("Inbox")
        expect(page.locator(".inbox-unified")).to_be_visible()
        for item in ["Water plants", "Oats"]:
            expect(page.get_by_text(item, exact=True)).to_have_count(0)
        visit("Filters & Labels")
        panel = page.locator(".filters-page")
        project = panel.get_by_label("Project", exact=True)
        project.select_option("inbox")
        for item in ["Water plants", "Oats"]:
            expect(panel.get_by_text(item, exact=True)).to_have_count(0)
        project.select_option("no-project")
        for item in ["Water plants", "Oats"]:
            expect(panel.get_by_text(item, exact=True)).to_be_visible()
        field = panel.get_by_label("Filter task text")
        field.fill("Oats")
        expect(panel.get_by_text("Water plants", exact=True)).to_have_count(0)
        field.press("Escape")
        expect(panel.get_by_text("Water plants", exact=True)).to_be_visible()
        check_saved_filter_layout(page, mobile=False)
        visit("Week")
        pool = page.locator(".week-unscheduled")
        expect(pool).to_have_count(0)
        toggle_unscheduled(page)
        for name, item in [("Reminders", "Water plants"), ("Shopping list", "Oats")]:
            group = pool.locator(".week-pool-group").filter(has_text=item)
            expect(group.locator("h4")).to_have_text(name)
        pool.get_by_label("Unscheduled project").select_option("inbox")
        for item in ["Water plants", "Oats"]:
            expect(pool.get_by_text(item, exact=True)).to_have_count(0)
        visit("Reminders")
        expect(page.get_by_text("Water plants", exact=True)).to_be_visible()
        expect(page.get_by_text("Oats", exact=True)).to_have_count(0)
        # Set an actual scheduled instant on the synthetic task, then inspect
        # the browser's real Notification objects without contacting a push service.
        page.evaluate("""async () => {
          async function call(op,args) {
            const response=await fetch('/api/lifeos/v1/'+op,{method:'POST',
              headers:{'content-type':'application/json','x-lifeos-client':'1'},body:JSON.stringify(args)});
            const data=await response.json();
            if (data.status !== 'ok') throw Error(data.error.code);
            return data;
          }
          const tasks=(await call('list',{kind:'Task',full:true})).items;
          const task=tasks.find(t=>t.title==='Water plants');
          if(!task.data.section_id || !task.area_id) throw Error('Missing reminder section');
          await call('update',{id:task.id,expected_revision:task.revision,mutation_key:'timed_reminder_test',
            data:{scheduled_at:new Date(Date.now()+3000).toISOString(),scheduled_has_time:true}});
        }""")
        page.reload()
        page.wait_for_function(
            """async () => {
          const reg=await navigator.serviceWorker.getRegistration('/lifeos/');
          const alerts=await reg?.getNotifications({tag:'lifeos-reminders'});
          return alerts?.length===1 && alerts[0].title==='LifeOS' && !alerts[0].body.includes('Water plants');
        }""",
            timeout=12000,
        )
        button("Disable notifications").click()
        expect(button("Enable notifications")).to_be_enabled()
        assert not errors, errors
        check_push(browser)
        print("PASS Overview, warm Week, independent scoped lists, native foreground reminder")
    finally:
        browser.close()
