"""Appearance picker acceptance against the synthetic Core on both layouts."""
import uuid
from playwright.sync_api import expect


def verify_appearance(page, core, url, mobile=False):
    prefix="Appearance "+uuid.uuid4().hex[:8]
    def create(kind, suffix, data, **scope):
        return core("create",{"kind":kind,"title":prefix+" "+suffix,"data":data,
            "mutation_key":uuid.uuid4().hex,**scope})["record"]
    def read(record):
        return core("get",{"id":record["id"]})["record"]
    def activate(locator):
        locator.tap() if mobile else locator.click()
    def visit(record):
        page.goto(url+"/lifeos#"+record["kind"].lower()+":"+record["id"])
        expect(page.locator(".header h1")).to_have_text(record["title"])
    def edit(record):
        label = record["kind"] + " options"
        action = "Edit " + record["kind"].lower()
        expect(page.locator(".project-view" if record["kind"] == "Project" else ".area-detail")).to_be_visible()
        trigger = page.get_by_role("combobox" if mobile else "button", name=label, exact=True)
        expect(trigger).to_be_enabled()
        if mobile:
            trigger.select_option(label=action)
        else:
            trigger.click()
            page.get_by_role("group", name=label, exact=True).get_by_role("button", name=action, exact=True).click()
        modal=page.get_by_role("dialog",name="Edit "+("projects" if record["kind"]=="Project" else "areas"),exact=True)
        expect(modal).to_be_visible()
        activate(modal.get_by_role("button",name="Choose icon and color",exact=True))
        return modal
    def choose(modal, icon, color):
        activate(modal.get_by_role("group",name="Icon color").get_by_role("button",name=color,exact=True))
        activate(modal.get_by_role("group",name="Project or area icon").get_by_role("button",name=icon,exact=True))
    def check(locator, icon, color):
        expect(locator).to_have_count(1)
        expect(locator).to_have_attribute("data-icon",icon)
        expect(locator).to_have_attribute("data-color",color)
        token="--color-date-overdue" if color=="red" else "--color-label-"+color
        expected=locator.evaluate("""(el, token) => {
            const probe=document.createElement('span');
            probe.style.color='var('+token+')';
            el.appendChild(probe);
            const color=getComputedStyle(probe).color;
            probe.remove();
            return color;
        }""",token)
        expect(locator).to_have_css("color",expected)
        expect(locator.locator("svg")).to_have_css("color",expected)

    area=create("Area","area",{"favorite":True})
    project=create("Project","project",{"favorite":True,"description":"Preserve"},area_id=area["id"])
    task=create("Task","task",{"due_date":"2000-01-01"},project_id=project["id"])
    for record, icon, color in [(project,"Code","Green"),(area,"Book open","Blue")]:
        visit(record)
        expect(page.locator(".header h1 .record-appearance")).to_have_count(0)
        modal=edit(record)
        grid=modal.get_by_role("group",name="Project or area icon")
        expect(grid.get_by_role("button")).to_have_count(144)
        assert grid.evaluate("""el => {
            const buttons=[...el.querySelectorAll('button')];
            return buttons.filter(node=>node.tabIndex===0).length===1 &&
              buttons.every(node=>node.querySelector('.record-appearance svg') &&
                node.clientHeight>=44 && node.clientWidth>=44) &&
              el.scrollWidth<=el.clientWidth+1;
        }""")
        search=modal.get_by_role("textbox",name="Search icons")
        search.fill("копилка")
        expect(grid.get_by_role("button")).to_have_count(1)
        search.press("ArrowDown")
        expect(grid.get_by_role("button",name="Piggy bank")).to_be_focused()
        page.keyboard.press("Enter")
        check(modal.locator(".appearance-trigger .record-appearance"),"piggy-bank","neutral")
        search.fill("no icon with this name")
        expect(grid.get_by_role("status")).to_be_visible()
        search.press("Escape")
        expect(grid.get_by_role("button")).to_have_count(144)
        if not mobile:
            search.press("ArrowDown")
            page.keyboard.press("Tab")
            expect(modal.get_by_role("button",name="Reset appearance",exact=True)).to_be_focused()
            page.keyboard.press("Shift+Tab")
            expect(grid.get_by_role("button",name="Piggy bank")).to_be_focused()
            page.keyboard.press("End")
            expect(grid.get_by_role("button",name="Sword",exact=True)).to_be_focused()
            page.keyboard.press("Shift+Tab")
            expect(search).to_be_focused()
            page.keyboard.press("Escape")
            expect(grid).to_have_count(0)
            trigger=modal.get_by_role("button",name="Choose icon and color",exact=True)
            expect(trigger).to_be_focused()
            activate(trigger)
        expect(modal.get_by_role("group",name="Icon color").get_by_role("button")).to_have_count(9)
        choose(modal,icon,color)
        key=icon.lower().replace(" ","-")
        check(modal.locator(".appearance-trigger .record-appearance"),key,color.lower())
        assert read(record)==record
        activate(modal.get_by_role("button",name="Cancel",exact=True))
        expect(modal).to_have_count(0)
        assert read(record)==record
        modal=edit(record)
        choose(modal,icon,color)
        if mobile:
            page.set_viewport_size({"width":320,"height":640})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            assert modal.locator(".appearance-panel").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
            page.set_viewport_size({"width":390,"height":844})
        activate(modal.get_by_role("button",name="Save changes",exact=True))
        expect(modal).to_have_count(0)
        check(page.locator(".header h1 .record-appearance"),key,color.lower())
        assert read(record)["data"]["icon"]==key
        assert read(record)["data"]["color"]==color.lower()
        page.reload()
        check(page.locator(".header h1 .record-appearance"),key,color.lower())
    if mobile:
        activate(page.get_by_role("navigation",name="Primary navigation").get_by_role("button",name="Browse"))
        nav=page.locator(".browse-page")
        expect(nav).to_be_visible()
        expect(nav).to_have_attribute("aria-busy","false")
        expect(nav.get_by_role("heading",name="Favorites",exact=True)).to_have_count(0)
        activate(page.locator(".mobile-nav").get_by_role("button",name="Favorites",exact=True))
        nav=page.get_by_role("region",name="Favorites",exact=True)
        expect(nav).to_have_attribute("aria-busy","false")
    else:
        nav=page.locator(".sidebar")
    for record,icon,color in [(project,"code","green"),(area,"book-open","blue")]:
        # A pinned record can also occur in its tree, so select the Favorites entry first.
        item=nav.get_by_role("button",name=record["title"],exact=True).first
        check(item.locator(".record-appearance"),icon,color)
    page.goto(url+"/lifeos#today")
    row=page.locator('.task-row[data-task-id="'+task["id"]+'"]')
    check(row.locator(".task-meta-destination .record-appearance"),"code","green")
    search=page.get_by_role("button",name="Search workspace",exact=True)
    activate(search)
    palette=page.get_by_role("dialog",name="Command palette",exact=True)
    field=palette.get_by_role("textbox",name="Search all records",exact=True)
    field.fill(project["title"])
    hit=palette.locator(".command-result").filter(has_text=project["title"])
    check(hit.locator(".record-appearance"),"code","green")
    activate(palette.get_by_role("button",name="Close command palette",exact=True))
    visit(project)
    modal=edit(project)
    search=modal.get_by_role("textbox",name="Search icons")
    search.fill("телескоп")
    choose(modal,"Telescope","Cyan")
    activate(modal.get_by_role("button",name="Save changes",exact=True))
    expect(modal).to_have_count(0)
    page.reload()
    check(page.locator(".page-heading-title .record-appearance"),"telescope","cyan")
    expect(page.locator(".page-heading-title .record-appearance svg")).to_have_css("width","28px")
    modal=edit(project)
    expect(modal.get_by_role("button",name="Telescope",exact=True)).to_have_attribute("aria-pressed","true")
    activate(modal.get_by_role("button",name="Reset appearance",exact=True))
    activate(modal.get_by_role("button",name="Save changes",exact=True))
    expect(modal).to_have_count(0)
    expect(page.locator(".header h1 .record-appearance")).to_have_count(0)
    updated=read(project)
    assert updated["data"]["icon"] is None and updated["data"]["color"] is None
    assert updated["data"]["description"]=="Preserve" and updated["area_id"]==area["id"]
    assert read(task)==task
    assert read(area)["data"]["color"]=="blue"
    for record in (task,project,area):
        current=read(record)
        core("archive",{"id":current["id"],"expected_revision":current["revision"],"mutation_key":uuid.uuid4().hex})
    page.goto(url+"/lifeos#tasks")
    print("PASS project and area icon/color draft, persist, search, metadata and reset",flush=True)
