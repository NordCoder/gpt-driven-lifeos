"""Independent final acceptance: real browser contexts sharing an isolated Core."""
from pathlib import Path
import os
import sys
import uuid
from playwright.sync_api import sync_playwright, expect
from notes_document_acceptance import explorer_option, note_row, note_entry, document_option

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    desktop = browser.new_context(viewport={"width":1360,"height":900})
    touch = browser.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
    a, b = desktop.new_page(), touch.new_page()
    errors = []
    for page in (a,b):
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(12000)

    def visit(page, route, selector):
        page.goto(url+"/lifeos#"+route)
        expect(page.locator(selector)).to_be_visible()

    def activate(page, locator):
        locator.tap() if page == b else locator.click()

    def core(page, op, args):
        result = page.evaluate("""async ({op,args})=>{
            const response=await fetch('/api/lifeos/v1/'+op,{method:'POST',credentials:'same-origin',
                headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},body:JSON.stringify(args)});
            return response.json();
        }""", {"op":op,"args":args})
        assert result["status"]=="ok",result
        return result

    def records(kind, title):
        return [r for r in core(a,"list",{"kind":kind,"query":title,"full":True,"limit":50})["items"] if r["title"]==title]

    def read(record):
        return core(a,"get",{"id":record["id"]})["record"]

    def new_project(page, title):
        visit(page,"projects",".data-view")
        activate(page,page.get_by_role("button",name="New project",exact=True))
        form=page.get_by_role("dialog",name="Create projects",exact=True)
        form.get_by_label("Title",exact=True).fill(title)
        return form

    def project_command(page, action):
        trigger=page.get_by_role("button",name="Project options",exact=True)
        activate(page,trigger)
        activate(page,page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name=action,exact=True))
        return trigger

    def edit_project(page, row):
        visit(page,"project:"+row["id"],".project-view")
        project_command(page,"Edit project")
        return page.get_by_role("dialog",name="Edit projects",exact=True)

    def refresh(page):
        if "#project:" in page.url:
            trigger=project_command(page,"Refresh workspace")
            expect(trigger).not_to_have_attribute("aria-busy","true")
        else:
            control=page.get_by_role("button",name="Refresh workspace",exact=True)
            expect(control).to_be_enabled()
            activate(page,control)
            expect(control).to_be_enabled()

    def heading(page,title):
        expect(page.locator("header.header h1")).to_have_text(title)

    try:
        # Keep a touch context on the old list while the desktop writes.
        visit(b,"projects",".data-view")
        title="UX24 V shared "+uuid.uuid4().hex[:8]
        form=new_project(a,title)
        writes=[]
        held=[]
        def hold_create(route):
            args=route.request.post_data_json
            if args.get("title")!=title:
                route.continue_()
                return
            writes.append(args)
            response=route.fetch()
            held.append((route,response))
        a.route("**/api/lifeos/v1/create",hold_create)
        button=form.get_by_role("button",name="Create",exact=True)
        button.evaluate("el=>{el.click();el.click()}")
        expect(form.get_by_role("button",name="Create",exact=True)).to_be_disabled()
        expect(form.locator('button[aria-busy="true"] .ui-spinner')).to_be_visible()
        expect(form.get_by_role("button",name="Cancel",exact=True)).to_be_disabled()
        for _ in range(50):
            if held: break
            a.wait_for_timeout(50)
        assert len(writes)==len(held)==1
        route,response=held.pop()
        route.fulfill(response=response)
        expect(form).to_have_count(0)
        a.unroute("**/api/lifeos/v1/create",hold_create)
        row=records("Project",title)[0]
        assert len(records("Project",title))==1 and row["revision"]==1
        print("PASS UX24 V SAVE-001/005 duplicate submission held receipt desktop",flush=True)

        refresh(b)
        activate(b,b.locator(".data-view").get_by_role("button",name=title,exact=True))
        heading(b,title)
        project_command(b,"Edit project")
        mobile_form=b.get_by_role("dialog",name="Edit projects",exact=True)
        renamed=title+" mobile"
        mobile_form.get_by_label("Title",exact=True).fill(renamed)
        activate(b,mobile_form.get_by_role("button",name="Save changes",exact=True))
        expect(mobile_form).to_have_count(0)
        heading(b,renamed)
        visit(a,"project:"+row["id"],".project-view")
        heading(a,renamed)
        assert read(row)["revision"]==2
        print("PASS UX24 V SYNC-001 desktop create mobile refresh edit desktop read",flush=True)

        # Both editors hold revision 2; only the first write may win.
        fa=edit_project(a,row)
        fb=edit_project(b,row)
        winner=title+" desktop winner"
        loser=title+" mobile draft"
        fa.get_by_label("Title",exact=True).fill(winner)
        fb.get_by_label("Title",exact=True).fill(loser)
        activate(a,fa.get_by_role("button",name="Save changes",exact=True))
        expect(fa).to_have_count(0)
        activate(b,fb.get_by_role("button",name="Save changes",exact=True))
        expect(fb.get_by_role("alert")).to_contain_text("REVISION_CONFLICT")
        expect(fb.get_by_label("Title",exact=True)).to_have_value(loser)
        actual=read(row)
        assert actual["revision"]==3 and actual["title"]==winner
        activate(b,fb.get_by_role("button",name="Cancel",exact=True))
        heading(b,winner)
        print("PASS UX24 V SAVE-003/004 SYNC-005 competing contexts retain losing draft",flush=True)

        # Auth expiry on a fresh write is definite, does not remove a form draft.
        form=edit_project(a,row)
        form.get_by_label("Title",exact=True).fill(title+" denied")
        def deny(route):
            route.fulfill(status=401,body="Unauthorized")
        a.route("**/api/lifeos/v1/update",deny)
        activate(a,form.get_by_role("button",name="Save changes",exact=True))
        expect(form.get_by_role("alert")).to_contain_text("AUTH_REQUIRED")
        expect(form.get_by_label("Title",exact=True)).to_have_value(title+" denied")
        assert read(row)==actual
        a.unroute("**/api/lifeos/v1/update",deny)
        activate(a,form.get_by_role("button",name="Cancel",exact=True))
        print("PASS UX24 V SAVE-009 definite auth rejection",flush=True)

        # Lost committed receipt, then auth denial during replay, then exact replay.
        title2=title+" lost"
        form=new_project(b,title2)
        form.get_by_label("Description",exact=True).fill("Frozen project description")
        form.get_by_label("Pin to Favorites",exact=True).check()
        activate(b,form.get_by_role("button",name="Advanced settings",exact=True))
        form.get_by_label("Notes",exact=True).fill("Frozen advanced notes")
        requests=[]
        def lose_then_deny(route):
            args=route.request.post_data_json
            if args.get("title")!=title2:
                route.continue_()
                return
            requests.append(args)
            if len(requests)==1:
                result=route.fetch().json()
                assert result["status"]=="ok"
                route.fulfill(status=200,json={"unexpected":True})
            elif len(requests)==2:
                route.fulfill(status=403,json={"status":"error","error":{"code":"ACCESS_DENIED"}})
            else:
                route.continue_()
        b.route("**/api/lifeos/v1/create",lose_then_deny)
        activate(b,form.get_by_role("button",name="Create",exact=True))
        retry=form.get_by_role("button",name="Retry request",exact=True)
        expect(retry).to_be_visible()
        expect(form.get_by_label("Title",exact=True)).to_be_disabled()
        for label in ("Area","Parent project","Description","Pin to Favorites","Notes"):
            expect(form.get_by_label(label,exact=True)).to_be_disabled()
        expect(form.get_by_role("button",name="Choose icon and color",exact=True)).to_be_disabled()
        expect(form.get_by_role("button",name="Advanced settings",exact=True)).to_be_disabled()
        expect(form.get_by_role("button",name="Cancel",exact=True)).to_be_disabled()
        b.keyboard.press("Escape")
        expect(form).to_be_visible()
        activate(b,retry)
        expect(form.get_by_role("alert")).to_contain_text("Result unknown")
        expect(retry).to_be_enabled()
        activate(b,retry)
        expect(form).to_have_count(0)
        assert len(requests)==3 and requests[0]==requests[1]==requests[2]
        assert len(records("Project",title2))==1
        row2=records("Project",title2)[0]
        assert row2["revision"]==1
        assert row2["data"]["description"]=="Frozen project description"
        assert row2["data"]["favorite"] is True
        assert row2["data"]["notes"]=="Frozen advanced notes"
        b.unroute("**/api/lifeos/v1/create",lose_then_deny)
        print("PASS UX24 V SAVE-002/009 exact replay survives auth failure touch",flush=True)

        # A page create receipt must not take over a route chosen after submission.
        visit(a,"pages",".pages-index")
        activate(a,a.get_by_role("button",name="New page",exact=True))
        form=a.get_by_role("dialog",name="Create page",exact=True)
        page_title=title+" delayed page"
        form.get_by_label("Title",exact=True).fill(page_title)
        page_receipts=[]
        def hold_page(route):
            if route.request.post_data_json.get("title")==page_title:
                page_receipts.append((route,route.fetch()))
            else:
                route.continue_()
        a.route("**/api/lifeos/v1/create",hold_page)
        activate(a,form.get_by_role("button",name="Create",exact=True))
        expect(form.get_by_role("button",name="Create",exact=True)).to_be_disabled()
        expect(form.locator('button[aria-busy="true"] .ui-spinner')).to_be_visible()
        for _ in range(50):
            if page_receipts: break
            a.wait_for_timeout(50)
        assert len(page_receipts)==1
        a.evaluate("location.hash='#projects'")
        heading(a,"Projects")
        route,response=page_receipts.pop()
        route.fulfill(response=response)
        expect(form).to_have_count(0)
        heading(a,"Projects")
        assert a.evaluate("location.hash")=="#projects" and len(records("WorkspacePage",page_title))==1
        a.unroute("**/api/lifeos/v1/create",hold_page)
        print("PASS UX24 V SAVE-006 late receipt does not hijack route",flush=True)

        # Authenticated reads can fail independently of the visible confirmed snapshot.
        visit(a,"project:"+row["id"],".project-view")
        heading(a,winner)
        def fail_read(route):
            if route.request.post_data_json.get("id")==row["id"]:
                route.fulfill(status=503,json={"status":"error","error":{"code":"DATABASE_UNAVAILABLE"}})
            else:
                route.continue_()
        a.route("**/api/lifeos/v1/get",fail_read)
        refresh(a)
        warning = a.get_by_text("Could not refresh. Your last confirmed changes are shown.", exact=True)
        expect(warning).to_be_visible()
        heading(a,winner)
        retry = a.get_by_role("button", name="Retry refresh", exact=True)
        expect(retry).to_be_enabled()
        a.unroute("**/api/lifeos/v1/get",fail_read)
        activate(a, retry)
        expect(warning).to_have_count(0)
        expect(retry).to_have_count(0)
        heading(a,winner)
        refresh(a)
        heading(a,winner)
        print("PASS UX24 V SAVE-010 failed refresh retains confirmed snapshot",flush=True)

        # A tab reload cannot reconstruct a form; only a non-content marker survives.
        reload_title=title+" interrupted"
        form=new_project(b,reload_title)
        replays=[]
        def lose_before_reload(route):
            args=route.request.post_data_json
            if args.get("title")!=reload_title:
                route.continue_()
                return
            replays.append(args)
            assert route.fetch().json()["status"]=="ok"
            route.fulfill(status=200,json={"unexpected":True})
        b.route("**/api/lifeos/v1/create",lose_before_reload)
        activate(b,form.get_by_role("button",name="Create",exact=True))
        expect(form.get_by_role("button",name="Retry request",exact=True)).to_be_visible()
        marker=b.evaluate("sessionStorage.getItem('lifeos.pending-mutations.v1')")
        assert marker and replays[0]["mutation_key"] in marker and reload_title not in marker
        def accept_unload(dialog):
            dialog.accept()
        b.on("dialog",accept_unload)
        b.reload()
        b.remove_listener("dialog",accept_unload)
        recovery=b.get_by_role("region",name="Interrupted changes",exact=True)
        expect(recovery).to_be_visible()
        assert len(replays)==1 and len(records("Project",reload_title))==1
        activate(b,recovery.get_by_role("button",name="Check Activity",exact=True))
        heading(b,"Activity")
        expect(b.locator(".activity-row button").filter(has_text=reload_title)).to_be_visible()
        feed=b.get_by_role("region",name="Recent changes",exact=True)
        assert feed.evaluate("""node=>{
            const days=[...node.querySelectorAll('h2 time')].map(t=>t.dateTime);
            return days.length>0&&days.length===new Set(days).size&&
              [...node.querySelectorAll('.activity-row button')].every(b=>{
                const day=document.getElementById(b.getAttribute('aria-describedby'));
                const time=b.querySelector('time');
                return day && time && time.textContent.length===8 &&
                  b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>=44;
              })
        }""")
        activate(b,recovery.locator("summary"))
        b.once("dialog",lambda dialog:dialog.accept())
        activate(b,recovery.get_by_role("button",name="Mark checked",exact=True))
        expect(recovery).to_have_count(0)
        b.unroute("**/api/lifeos/v1/create",lose_before_reload)
        print("PASS UX24 V SAVE-007 reload marker and manual reconciliation touch",flush=True)

        # A late activity lookup must not override a route chosen while it was pending.
        held_activity=[]
        def hold_activity(route):
            held_activity.append(route)
        b.route("**/api/lifeos/v1/get",hold_activity,times=1)
        change=feed.locator(".activity-row button").filter(has_text=reload_title)
        with b.expect_request("**/api/lifeos/v1/get"):
            activate(b,change)
        expect(change).to_have_attribute("aria-busy","true")
        b.evaluate("location.hash='inbox'")
        expect(b.locator(".inbox-unified")).to_be_visible()
        with b.expect_response("**/api/lifeos/v1/get"):
            held_activity[0].continue_()
        b.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        expect(b.locator(".inbox-unified")).to_be_visible()
        assert b.evaluate("location.hash")=="#inbox"

        # Mobile-created project is visible on desktop and archives back to mobile.
        form=edit_project(a,row2)
        a.once("dialog",lambda dialog:dialog.accept())
        activate(a,form.get_by_role("button",name="Archive",exact=True))
        expect(form).to_have_count(0)
        expect(a.locator(".archive-page")).to_be_visible()
        assert read(row2)["archived_at"]
        visit(b,"archive",".archive-page")
        expect(b.locator(".archive-page").get_by_role("button",name="Restore "+title2,exact=True)).to_be_visible()
        print("PASS UX24 V SYNC-002 mobile create desktop archive mobile visibility",flush=True)

        # Stale mobile delete must never archive a newer desktop edit.
        note=core(a,"create",{"kind":"JournalEntry","title":title+" note",
                "data":{"date":"2026-03-11","body":"First version"},"mutation_key":uuid.uuid4().hex})["record"]
        visit(b,"journal","[data-notes-workspace]")
        notes=b.locator("[data-notes-workspace]")
        expect(note_entry(notes,note["id"],note["title"])).to_be_visible()
        edited=core(a,"update",{"id":note["id"],"expected_revision":note["revision"],
                "title":title+" revised","data":{"body":"Edited on desktop"},"mutation_key":uuid.uuid4().hex})["record"]
        b.once("dialog",lambda dialog:dialog.accept())
        with b.expect_response("**/api/lifeos/v1/archive") as rejected:
            explorer_option(b,note_row(notes,note["id"]),"Note options: "+note["title"],"Delete note")
        assert rejected.value.status==409 and rejected.value.json()["error"]["code"]=="REVISION_CONFLICT"
        conflict=b.locator('[data-folder-phase="error"]')
        expect(conflict).to_contain_text("Note changed elsewhere")
        assert read(note)==edited
        activate(b,conflict.get_by_role("button",name="Refresh notes",exact=True))
        expect(conflict).to_have_count(0)
        activate(b,note_entry(notes,note["id"],edited["title"]))
        expect(notes.get_by_role("heading",name=edited["title"],exact=True)).to_be_visible()
        assert read(note)==edited
        b.once("dialog",lambda dialog:dialog.accept())
        document_option(b,"Delete note")
        expect(notes).to_have_attribute("data-note-space","journal")
        expect(note_row(notes,note["id"])).to_have_count(0)
        archived=read(note)
        assert archived["archived_at"] and archived["revision"]==edited["revision"]+1
        assert archived["data"]==edited["data"]
        print("PASS stale note deletion, manual refresh and explicit confirmation of the new version",flush=True)

        # Capture transfer: first step confirmed, second receipt lost; retry only the archive.
        capture=core(a,"create",{"kind":"Capture","title":title+" capture","data":{"body":"Synthetic note"},"mutation_key":uuid.uuid4().hex})["record"]
        visit(a,"search",".workspace-search")
        a.get_by_label("Search all records",exact=True).fill(capture["title"])
        activate(a,a.get_by_role("button",name=capture["title"],exact=False))
        form=a.get_by_role("dialog",name="Edit inbox",exact=True)
        creates,archives=[],[]
        def observe_create(route):
            if route.request.post_data_json.get("title")==capture["title"]:
                creates.append(route.request.post_data_json)
            route.continue_()
        def lose_archive(route):
            args=route.request.post_data_json
            if args.get("id")!=capture["id"]:
                route.continue_()
                return
            archives.append(args)
            if len(archives)==1:
                assert route.fetch().json()["status"]=="ok"
                route.fulfill(status=200,json={"unexpected":True})
            else:
                route.continue_()
        a.route("**/api/lifeos/v1/create",observe_create)
        a.route("**/api/lifeos/v1/archive",lose_archive)
        activate(a,form.get_by_role("button",name="Move to tasks",exact=True))
        expect(form.get_by_role("alert")).to_contain_text("Task created; capture archive not confirmed")
        activate(a,form.get_by_role("button",name="Retry request",exact=True))
        expect(form).to_have_count(0)
        assert len(creates)==1 and len(archives)==2 and archives[0]==archives[1]
        assert read(capture)["archived_at"] and len(records("Task",capture["title"]))==1
        a.unroute("**/api/lifeos/v1/create",observe_create)
        a.unroute("**/api/lifeos/v1/archive",lose_archive)
        print("PASS UX24 V SAVE-012 partial transfer resumes only pending step",flush=True)

        # Bounded viewport smoke, no claim of native OS keyboard or screen-reader coverage.
        for width,height in [(360,640),(390,844),(430,932),(768,1024),(1024,768)]:
            b.set_viewport_size({"width":width,"height":height})
            form=new_project(b,title+" viewport")
            expect(form.get_by_label("Title",exact=True)).to_be_visible()
            assert b.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            activate(b,form.get_by_role("button",name="Cancel",exact=True))
            expect(form).to_have_count(0)
        for width,height in [(1280,720),(1440,900),(1920,1080),(3440,1440)]:
            a.set_viewport_size({"width":width,"height":height})
            form=new_project(a,title+" viewport")
            expect(form.get_by_label("Title",exact=True)).to_be_visible()
            assert a.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            a.keyboard.press("Escape")
            expect(form).to_have_count(0)
        print("PASS UX24 V EDGE-007/008/009 editor viewport smoke",flush=True)
        assert not errors,errors
    except Exception:
        a.screenshot(path=str(output/"ux24-stage5-desktop-failure.png"))
        b.screenshot(path=str(output/"ux24-stage5-touch-failure.png"))
        raise
    finally:
        desktop.close()
        touch.close()
        browser.close()
