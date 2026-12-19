"""Independent UX24 workspace acceptance, with synthetic records only."""
import os
import sys
import uuid
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from finance_acceptance import verify_finance

url=sys.argv[1]
output=Path(os.environ.get("BROWSER_ARTIFACTS","test-results/browser"))
output.mkdir(parents=True,exist_ok=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    for touch in (False,True):
        device="touch" if touch else "desktop"
        context=browser.new_context(viewport={"width":390,"height":844} if touch else {"width":1360,"height":900},
                                    is_mobile=touch,has_touch=touch)
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        def activate(locator):
            locator.tap() if touch else locator.click()
        def visit(route,selector):
            page.goto(url+"/lifeos#"+route)
            expect(page.locator(selector)).to_be_visible()
        def core(op,args):
            result=page.evaluate("""async ({op,args})=>{
                const response=await fetch('/api/lifeos/v1/'+op,{method:'POST',credentials:'same-origin',
                    headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},body:JSON.stringify(args)});
                return response.json();
            }""",{"op":op,"args":args})
            assert result["status"]=="ok",result
            return result
        created=[]
        prefix="UX24 IV "+device
        def create(kind,suffix,data,**scope):
            row=core("create",{"kind":kind,"title":prefix+" "+suffix,"data":data,"mutation_key":uuid.uuid4().hex,**scope})["record"]
            created.append(row["id"])
            return row
        def read(row):
            return core("get",{"id":row["id"]})["record"]
        def confirm_click(locator):
            page.once("dialog",lambda dialog:dialog.accept())
            activate(locator)
        try:
            visit("collections",".collection-view")
            # Exercise all restore variants with varying row heights and an unbroken title.
            for kind,data in (("Task",{}), ("Section",{"scope_type":"global","position":0}), ("Area",{})):
                item=create(kind,("long"*42 if kind=="Area" else kind),data)
                assert core("archive",{"id":item["id"], "expected_revision":item["revision"],
                    "mutation_key":uuid.uuid4().hex})["status"]=="ok"
            archived_times={record_id:core("get",{"id":record_id})["record"]["archived_at"]
                            for record_id in created}
            visit("archive",".archive-page")
            for selector in (".archive-task",".archive-section",".archive-record"):
                expect(page.locator(selector+" .archive-restore").first).to_be_visible()
            visible_ids=page.locator(".archive-page .task-row").evaluate_all(
                "rows=>rows.map(row=>row.dataset.recordId)")
            chronology=[archived_times[item] for item in visible_ids if item in archived_times]
            assert chronology==sorted(archived_times.values(),reverse=True)
            expect(page.locator(".archive-page h2 time").first).to_be_visible()
            assert page.locator(".archive-page").evaluate("""root=>{
                const buttons=[...root.querySelectorAll('.archive-restore')];
                const right=buttons[0].getBoundingClientRect().right;
                return root.scrollWidth<=root.clientWidth+1 && buttons.every(button=>{
                    const b=button.getBoundingClientRect(), r=button.parentElement.getBoundingClientRect();
                    const text=button.previousElementSibling.getBoundingClientRect();
                    return Math.abs(b.right-right)<1 && Math.abs(b.top+b.height/2-r.top-r.height/2)<1 &&
                        b.height>=44 && text.right<=b.left && b.right<=innerWidth &&
                        button.scrollWidth<=button.clientWidth+1;
                });
            }""")
            if touch:
                viewport = page.viewport_size
                page.set_viewport_size({"width": 320, "height": 568})
                page.evaluate("document.documentElement.style.fontSize = '200%'")
                assert page.locator(".archive-page").evaluate("""root => {
                    const rows = [...root.querySelectorAll('.task-row-inner')];
                    return root.scrollWidth <= root.clientWidth + 1 && rows.length >= 3 && rows.every(row => {
                        const title = row.querySelector('.task-row-title');
                        const text = title.getBoundingClientRect();
                        const meta = row.querySelector('.task-row-meta').getBoundingClientRect();
                        const restore = row.querySelector('.archive-restore').getBoundingClientRect();
                        const style = getComputedStyle(title);
                        return parseFloat(style.lineHeight) >= parseFloat(style.fontSize) * 1.2 &&
                            text.bottom <= Math.min(meta.top, restore.top) + 1 &&
                            meta.right <= restore.left && restore.right <= innerWidth && restore.height >= 44;
                    });
                }"""), "Large archive text must leave the restore action clear"
                page.evaluate("document.documentElement.style.removeProperty('font-size')")
                page.set_viewport_size(viewport)
                print("PASS archive keeps enlarged titles clear of metadata and Restore")
            kind_filter=page.get_by_role("combobox",name="Record type",exact=True)
            assert kind_filter.evaluate('''el=>{
                const r=el.getBoundingClientRect();
                return r.height>=44 && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
            }''')
            kind_filter.select_option("Section")
            expect(page.locator(".archive-section").first).to_be_visible()
            expect(page.locator(".archive-task,.archive-record")).to_have_count(0)
            kind_filter.select_option("")
            expect(page.locator(".archive-task").first).to_be_visible()
            print("PASS archive order, filters and aligned restore actions",device,flush=True)
            visit("collections",".collection-view")
            area=create("Area","area",{})
            project=create("Project","project",{},area_id=area["id"])
            fields=[
                {"key":"score","label":"Score","type":"number"},
                {"key":"tags","label":"Tags","type":"multi_select","options":["alpha","beta"]},
                {"key":"rating","label":"Rating","type":"rating"},
                {"key":"related","label":"Related project","type":"relation","target":"Project"},
            ]
            table=create("Collection","table",{"fields":fields},area_id=area["id"])
            row=create("CollectionRecord","row",{"score":50,"tags":["alpha"],"rating":3},collection_id=table["id"])
            visit("collection:"+table["id"],".collection-detail")
            activate(page.get_by_role("button",name="Edit collection",exact=True))
            editor=page.get_by_role("dialog",name="Edit collections",exact=True)
            expect(editor.get_by_label("Field 1 key",exact=True)).to_be_disabled()
            expect(editor.get_by_label("Field 1 type",exact=True)).to_be_disabled()
            expect(editor.get_by_role("button",name="Remove field 1",exact=True)).to_be_disabled()
            editor.get_by_label("Field 1 label",exact=True).fill("Points")
            activate(editor.get_by_role("button",name="+ Add field",exact=True))
            editor.get_by_label("Field 5 label",exact=True).fill("Comment")
            activate(editor.get_by_role("button",name="Save changes",exact=True))
            expect(editor).to_have_count(0)
            edited=read(table)
            assert edited["data"]["fields"][0]["key"]=="score" and edited["data"]["fields"][0]["label"]=="Points"
            assert edited["data"]["fields"][4]["label"]=="Comment" and read(row)==row
            activate(page.get_by_role("button",name="Edit collection",exact=True))
            expect(editor.get_by_label("Field 1 label",exact=True)).to_have_value("Points")
            # The advanced editor obeys the same non-destructive schema rule.
            editor.get_by_label("Field definitions",exact=True).fill("[]")
            activate(editor.get_by_role("button",name="Save changes",exact=True))
            expect(editor.get_by_role("alert")).to_contain_text("Existing field")
            assert read(table)==edited
            activate(editor.get_by_role("button",name="Cancel",exact=True))
            print("PASS UX24 IV COL-002/003/004/005/006/013 safe schema editor",device,flush=True)

            activate(page.locator(".collection-detail").get_by_role("button",name=row["title"],exact=True))
            form=page.get_by_role("dialog",name="Edit rows",exact=True)
            form.get_by_label("Points",exact=True).fill("80")
            form.get_by_role("checkbox",name="beta",exact=True).check()
            form.get_by_label("Rating",exact=True).fill("7")
            form.get_by_label("Related project",exact=True).select_option(project["id"])
            form.get_by_label("Comment",exact=True).fill("Preserved row")
            activate(form.get_by_role("button",name="Save changes",exact=True))
            expect(form).to_have_count(0)
            updated=read(row)
            assert updated["data"]=={"score":80,"tags":["alpha","beta"],"rating":7,"related":project["id"],"field_1":"Preserved row"}
            expect(page.locator(".collection-detail").get_by_text("Preserved row",exact=True)).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            print("PASS UX24 IV COL-008/012 typed row fields and viewport",device,flush=True)

            activate(page.locator(".collection-detail").get_by_role("button",name=row["title"],exact=True))
            confirm_click(form.get_by_role("button",name="Archive",exact=True))
            expect(form).to_have_count(0)
            archived=read(row)
            assert archived["archived_at"] and archived["data"]==updated["data"]
            visit("archive",".archive-page")
            archive=page.locator(".archive-page")
            archive.get_by_label("Record type",exact=True).select_option("CollectionRecord")
            activate(archive.locator('[data-record-id="'+row["id"]+'"]').get_by_role("button",name="Restore "+row["title"],exact=True))
            restore=page.get_by_role("dialog",name="Restore rows",exact=True)
            expect(restore.get_by_role("button",name="Save changes",exact=True)).to_have_count(0)
            confirm_click(restore.get_by_role("button",name="Restore",exact=True))
            expect(restore).to_have_count(0)
            restored=read(row)
            assert restored["archived_at"] is None and restored["data"]==updated["data"]
            visit("collection:"+table["id"],".collection-detail")
            activate(page.get_by_role("button",name="Edit collection",exact=True))
            confirm_click(editor.get_by_role("button",name="Archive",exact=True))
            expect(page.locator(".archive-page")).to_be_visible()
            assert read(row)==restored
            archive.get_by_label("Record type",exact=True).select_option("Collection")
            activate(archive.locator('[data-record-id="'+table["id"]+'"]').get_by_role("button",name="Restore "+table["title"],exact=True))
            restore=page.get_by_role("dialog",name="Restore collections",exact=True)
            confirm_click(restore.get_by_role("button",name="Restore",exact=True))
            expect(restore).to_have_count(0)
            visit("collection:"+table["id"],".collection-detail")
            expect(page.locator(".collection-detail").get_by_role("button",name=row["title"],exact=True)).to_be_visible()
            assert read(row)==restored
            print("PASS UX24 IV SPACE-011 COL-010/011 row and table restore preserves relations",device,flush=True)

            dashboard=create("WorkspacePage","dashboard",{"layout":[{"key":"table","type":"table","title":"Scores",
                "source":{"kind":"CollectionRecord","collection_id":table["id"]},"columns":[{"field":"title"}]}]})
            visit("page:"+dashboard["id"],".dashboard-page")
            activate(page.get_by_role("button",name="Edit page",exact=True))
            builder=page.get_by_role("dialog",name="Edit page",exact=True)
            activate(builder.locator("summary").filter(has_text="Formulas (0)"))
            activate(builder.get_by_role("button",name="+ Formula",exact=True))
            builder.get_by_label("Formula 1 label",exact=True).fill("Percent")
            builder.get_by_label("Formula 1 operation",exact=True).select_option("percent")
            builder.get_by_label("Formula 1 left type",exact=True).select_option("field")
            builder.get_by_label("Formula 1 left",exact=True).select_option("data.score")
            builder.get_by_label("Formula 1 right",exact=True).fill("100")
            activate(builder.get_by_role("button",name="+ Column",exact=True))
            builder.get_by_label("Column 2 field",exact=True).select_option("calc.formula_1")
            builder.get_by_label("Column 2 format",exact=True).select_option("percent")
            expect(builder.get_by_role("button",name="Remove formula 1",exact=True)).to_be_disabled()
            activate(builder.get_by_role("button",name="Preview",exact=True))
            expect(builder.locator(".builder-preview").get_by_text("80%",exact=True)).to_be_visible()
            assert read(dashboard)==dashboard
            activate(builder.get_by_role("button",name="Save changes",exact=True))
            expect(builder).to_have_count(0)
            expect(page.locator(".dashboard-page").get_by_text("80%",exact=True)).to_be_visible()
            saved=read(dashboard)
            assert saved["data"]["layout"][0]["formulas"][0]["left"]=="data.score"
            assert saved["data"]["layout"][0]["key"]=="table"
            print("PASS UX24 IV BUILD-007/008/010 formula and read-only preview",device,flush=True)

            study=create("Area","study",{"area_view":"study"})
            subjects=create("Collection","subjects",{"fields":[{"key":"points","label":"Points","type":"number"},{"key":"maximum","label":"Maximum","type":"number"},{"key":"state","label":"State","type":"status","options":["active"]}]},area_id=study["id"])
            a=create("CollectionRecord","subject A",{"points":4,"maximum":10,"state":"active"},collection_id=subjects["id"])
            b=create("CollectionRecord","subject B",{"points":5,"maximum":10,"state":"active"},collection_id=subjects["id"])
            note=create("JournalEntry","note A",{"date":"2026-12-08","body":"A","subject_id":a["id"]},area_id=study["id"])
            note_b=create("JournalEntry","note B",{"date":"2026-12-08","body":"B","subject_id":b["id"]},area_id=study["id"])
            visit("area:"+study["id"],".area-detail")
            def fail_subject(route):
                args=route.request.post_data_json
                if args.get("subject_id")==a["id"]:
                    route.fulfill(status=503,json={"status":"error","code":"OFFLINE"})
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/list",fail_subject)
            panel_a=page.locator(".study-subject").filter(has=page.get_by_text(a["title"],exact=True))
            panel_b=page.locator(".study-subject").filter(has=page.get_by_text(b["title"],exact=True))
            activate(panel_a.locator(".study-subject-toggle"))
            expect(panel_a.get_by_role("button",name="Retry "+a["title"],exact=True)).to_be_visible()
            activate(panel_b.locator(".study-subject-toggle"))
            expect(panel_b.get_by_role("button",name="Notes for "+b["title"],exact=True)).to_be_visible()
            expect(panel_b.locator(".study-subject-heading .ui-spinner")).to_have_count(0)
            expect(panel_b.get_by_role("button",name="Retry "+b["title"],exact=True)).to_have_count(0)
            expect(panel_a.get_by_role("button",name="Retry "+a["title"],exact=True)).to_be_visible()
            page.unroute("**/api/lifeos/v1/list",fail_subject)
            held=[]
            def hold_subject(route):
                if route.request.post_data_json.get("subject_id")==a["id"]:
                    held.append((route,route.fetch()))
                else:
                    route.continue_()
            page.route("**/api/lifeos/v1/list",hold_subject)
            activate(panel_a.get_by_role("button",name="Retry "+a["title"],exact=True))
            ring=panel_a.locator(".study-subject-heading .ui-spinner")
            expect(ring).to_be_visible()
            expect(panel_b.locator(".study-subject-heading .ui-spinner")).to_have_count(0)
            expect(panel_a.locator(".study-subject-heading")).to_have_attribute("aria-busy","true")
            expect(panel_a.get_by_text("Loading…",exact=True)).to_have_count(0)
            for _ in range(50):
                if len(held)>=2: break
                page.wait_for_timeout(50)
            assert held
            for route,response in held:
                route.fulfill(response=response)
            page.unroute("**/api/lifeos/v1/list",hold_subject)
            expect(ring).to_have_count(0)
            expect(panel_a.get_by_role("button",name="Retry "+a["title"],exact=True)).to_have_count(0)
            expect(panel_a.get_by_role("button",name=note["title"],exact=True)).to_have_count(0)
            expect(panel_b.get_by_role("button",name=note_b["title"],exact=True)).to_have_count(0)
            print("PASS contextual subject spinner, isolation and settling",device,flush=True)
            activate(panel_a.get_by_role("button",name="Notes for "+a["title"],exact=True))
            notes = page.locator("[data-notes-workspace]")
            expect(notes.get_by_role("button",name=note["title"],exact=True)).to_be_visible()
            expect(notes.get_by_role("button",name=note_b["title"],exact=True)).to_have_count(0)
            visit("area:"+study["id"],".area-detail")
            activate(panel_b.locator(".study-subject-toggle"))
            activate(panel_b.get_by_role("button",name="Notes for "+b["title"],exact=True))
            expect(notes.get_by_role("button",name=note_b["title"],exact=True)).to_be_visible()
            expect(notes.get_by_role("button",name=note["title"],exact=True)).to_have_count(0)
            print("PASS UX24 IV STUDY-010 isolated subject retry and scoped documents",device,flush=True)

            verify_finance(page,visit,activate,create,created,prefix)
            visit("integrations",".data-view")
            expect(page.locator(".data-view").get_by_role("button",name="New context document",exact=True)).to_have_count(0)
            open_record=page.locator(".data-view").get_by_role("button",name="Synthetic context",exact=True)
            activate(open_record)
            readonly=page.get_by_role("dialog",name="View context documents",exact=True)
            expect(readonly).to_be_visible()
            expect(readonly.get_by_role("button",name="Save changes",exact=True)).to_have_count(0)
            expect(readonly.get_by_role("button",name="Archive",exact=True)).to_have_count(0)
            activate(readonly.get_by_role("button",name="Close",exact=True).last)
            print("PASS UX24 IV OTHER-010 provider history read-only",device,flush=True)
            assert not errors,errors
            page.screenshot(path=str(output/("ux24-stage4-"+device+".png")))
        except Exception:
            page.screenshot(path=str(output/("ux24-stage4-"+device+"-failure.png")))
            raise
        finally:
            # Fixture is isolated; archive only our synthetic records in reverse dependency order.
            for record_id in reversed(created):
                row=core("get",{"id":record_id})["record"]
                if not row.get("archived_at"):
                    core("archive",{"id":record_id,"expected_revision":row["revision"],"mutation_key":uuid.uuid4().hex})
            context.close()
    browser.close()
