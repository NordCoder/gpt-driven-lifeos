"""Exercise the specialized editor with the real synthetic Core and browser."""
import uuid
from playwright.sync_api import expect


def verify_project_editor(page, core, url, mobile=False):
    prefix = "Project editor " + uuid.uuid4().hex[:8]
    def create(kind, suffix, data=None, **scope):
        return core("create", {"kind":kind,"title":prefix+" "+suffix,
            "data":data or {},"mutation_key":uuid.uuid4().hex,**scope})["record"]
    def read(record):
        return core("get", {"id":record["id"]})["record"]
    def activate(locator):
        locator.tap() if mobile else locator.click()
    def visit(record):
        page.goto(url+"/lifeos#project:"+record["id"])
        expect(page.locator(".header h1")).to_have_text(record["title"])
        expect(page.locator(".project-view")).to_be_visible()
    def command(action):
        control=page.get_by_role("combobox" if mobile else "button",name="Project options",exact=True)
        expect(control).to_be_enabled()
        if mobile:
            control.select_option(label=action)
        else:
            control.click()
            page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name=action,exact=True).click()
    def advanced(dialog):
        activate(dialog.get_by_role("button",name="Advanced settings",exact=True))
    def geometry(dialog):
        bounds=dialog.bounding_box()
        footer=dialog.locator(".modal-footer").bounding_box()
        assert bounds and footer
        assert dialog.evaluate("""el => {
            const r=el.getBoundingClientRect(), footer=el.querySelector('.modal-footer').getBoundingClientRect();
            const viewport=window.visualViewport;
            const top=viewport?viewport.offsetTop:0;
            const bottom=viewport?viewport.offsetTop+viewport.height:innerHeight;
            return r.width<=innerWidth+1 && r.left>=-1 && r.right<=innerWidth+1 &&
              r.top>=top-1 && r.bottom<=bottom+1 && el.scrollTop===0 &&
              footer.bottom<=bottom+1 && footer.bottom<=r.bottom+1 && footer.top>=r.top-1 &&
              el.scrollWidth<=el.clientWidth+1;
        }"""), {"dialog":bounds,"footer":footer}
        assert dialog.locator(".project-editor-scroll").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        assert dialog.locator(".project-editor-fields").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    area=create("Area","area")
    goal=create("Goal","goal",area_id=area["id"])
    parent=create("Project","parent",{"goal_id":goal["id"]},area_id=area["id"])
    # The route reconciles a newly created project with the navigation catalog.
    # Do not replace the document while its initial reads are still starting.
    visit(parent)
    command("Add subproject")
    dialog=page.get_by_role("dialog",name="Create projects",exact=True)
    expect(dialog.locator("h2")).to_have_text("Add project")
    expect(dialog.locator(".kicker")).to_have_count(0)
    name=dialog.get_by_label("Title",exact=True)
    expect(name).to_be_focused()
    expect(dialog.get_by_role("button",name="Create",exact=True)).to_be_disabled()
    expect(dialog.get_by_label("Area",exact=True)).to_have_value(area["id"])
    expect(dialog.get_by_label("Parent project",exact=True)).to_have_value(parent["id"])
    # Require confirmed catalog entries, not the temporary unavailable options.
    expect(dialog.get_by_label("Area",exact=True).locator("option:checked")).to_have_text(area["title"])
    expect(dialog.get_by_label("Parent project",exact=True).locator("option:checked")).to_have_text(parent["title"])
    expect(dialog.get_by_label("Description",exact=True)).to_be_visible()
    expect(dialog.get_by_label("Pin to Favorites",exact=True)).to_be_visible()
    expect(dialog.get_by_label("Goal",exact=True)).to_have_count(0)
    expect(dialog.get_by_label("Progress",exact=True)).to_have_count(0)
    draft=prefix+" child"
    name.fill(draft)
    name.dispatch_event("keydown",{"key":"Enter","isComposing":True})
    expect(dialog).to_be_visible()
    trigger=dialog.get_by_role("button",name="Choose icon and color",exact=True)
    activate(trigger)
    activate(dialog.get_by_role("group",name="Icon color").get_by_role("button",name="Purple",exact=True))
    activate(dialog.get_by_role("group",name="Project or area icon").get_by_role("button",name="Code",exact=True))
    geometry(dialog)
    activate(dialog.get_by_role("button",name="Done",exact=True))
    expect(trigger).to_be_focused()
    expect(name).to_have_value(draft)
    expect(trigger.locator(".record-appearance")).to_have_attribute("data-icon","code")
    expect(trigger.locator(".record-appearance")).to_have_attribute("data-color","purple")
    dialog.get_by_label("Description",exact=True).fill("Description stays")
    dialog.get_by_label("Pin to Favorites",exact=True).check()
    advanced(dialog)
    expect(dialog.get_by_label("Goal",exact=True)).to_have_value(goal["id"])
    expect(dialog.get_by_label("Goal",exact=True).locator("option:checked")).to_have_text(goal["title"])
    dialog.get_by_label("Status",exact=True).select_option("paused")
    dialog.get_by_label("Target date",exact=True).fill("2090-06-01")
    dialog.get_by_label("Progress",exact=True).fill("42")
    dialog.get_by_label("Notes",exact=True).fill("Preserve hidden notes")
    if mobile:
        for width,height in ((320,440),(390,640),(844,390),(390,844)):
            page.set_viewport_size({"width":width,"height":height})
            geometry(dialog)
            expect(name).to_have_value(draft)
            notes=dialog.get_by_label("Notes",exact=True)
            expect(notes).to_have_value("Preserve hidden notes")
            notes.scroll_into_view_if_needed()
            expect(notes).to_be_in_viewport(ratio=0.5)
            geometry(dialog)
            expect(dialog.get_by_role("button",name="Create",exact=True)).to_be_enabled()
        expect(dialog.locator(".mobile-task-grabber-area")).to_be_visible()
    else:
        assert dialog.bounding_box()["width"]<=480
        expect(dialog.locator(".mobile-task-grabber-area")).not_to_be_visible()
    advanced(dialog)
    expect(dialog.get_by_label("Notes",exact=True)).to_have_count(0)
    assert not core("list",{"kind":"Project","query":draft,"full":True})["items"]
    activate(dialog.get_by_role("button",name="Create",exact=True))
    expect(dialog).to_have_count(0)
    created=next(row for row in core("list",{"kind":"Project","query":draft,"full":True})["items"] if row["title"]==draft)
    assert created["area_id"]==area["id"] and created["project_id"]==parent["id"]
    expected={"description":"Description stays","favorite":True,"icon":"code","color":"purple",
        "goal_id":goal["id"],"status":"paused","progress":42,"target_date":"2090-06-01","notes":"Preserve hidden notes"}
    for key,value in expected.items():
        assert created["data"][key]==value,(key,created["data"])
    visit(created)
    command("Edit project")
    edit=page.get_by_role("dialog",name="Edit projects",exact=True)
    expect(edit.locator("h2")).to_have_text("Edit project")
    expect(edit.get_by_label("Notes",exact=True)).to_have_count(0)
    expect(edit.get_by_role("textbox",name="Description",exact=True)).to_have_value(expected["description"])
    expect(edit.get_by_label("Pin to Favorites",exact=True)).to_be_checked()
    expect(edit.get_by_label("Title",exact=True)).to_have_value(draft)
    renamed=draft+" renamed"
    edit.get_by_label("Title",exact=True).fill(renamed)
    activate(edit.get_by_role("button",name="Save changes",exact=True))
    expect(edit).to_have_count(0)
    expect(page.locator(".header h1")).to_have_text(renamed)
    after=read(created)
    assert after["data"]==created["data"] and after["revision"]==created["revision"]+1
    assert after["project_id"]==parent["id"] and after["area_id"]==area["id"]
    command("Edit project")
    edit.get_by_label("Title",exact=True).fill("Discarded draft")
    advanced(edit)
    edit.get_by_label("Notes",exact=True).fill("Discarded notes")
    if mobile:
        grab=edit.locator(".mobile-task-grabber-area")
        box=grab.bounding_box()
        # Exercise the shared captured-pointer dismissal path, not a click on Close.
        x=box["x"]+box["width"]/2
        y=box["y"]+box["height"]/2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x,y+100,steps=8)
        page.mouse.up()
    else:
        page.keyboard.press("Escape")
    expect(edit).to_have_count(0)
    assert read(created)==after
    command("Edit project")
    expect(edit.get_by_label("Title",exact=True)).to_have_value(renamed)
    advanced(edit)
    expect(edit.get_by_label("Notes",exact=True)).to_have_value(expected["notes"])
    activate(edit.get_by_role("button",name="Cancel",exact=True))
    expect(edit).to_have_count(0)
    command("Edit project")
    page.once("dialog",lambda confirmation: confirmation.accept())
    activate(edit.get_by_role("button",name="Archive",exact=True))
    expect(edit).to_have_count(0)
    archived=read(created)
    assert archived["archived_at"] and archived["data"]==after["data"]
    restored=core("restore",{"id":created["id"],"expected_revision":archived["revision"],"mutation_key":uuid.uuid4().hex})["record"]
    assert not restored["archived_at"] and restored["data"]==after["data"]
    for row in (restored,parent,goal,area):
        current=read(row)
        core("archive",{"id":current["id"],"expected_revision":current["revision"],"mutation_key":uuid.uuid4().hex})
    page.goto(url+"/lifeos#tasks")
    print("PASS compact project editor, advanced draft, geometry, dismiss and archive",flush=True)
