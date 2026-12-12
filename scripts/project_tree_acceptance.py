"""Nested project acceptance against the synthetic Core, shared by both suites."""
import uuid
from playwright.sync_api import expect


def verify_project_tree(page, core, url, mobile=False):
    prefix = "Hierarchy " + uuid.uuid4().hex[:8]
    def create(kind, suffix, **scope):
        return core("create", {"kind":kind, "title":prefix+" "+suffix,
            "mutation_key":uuid.uuid4().hex, **scope})["record"]
    def read(record):
        return core("get", {"id":record["id"]})["record"]
    def visit(record):
        page.goto(url+"/lifeos#project:"+record["id"])
        expect(page.locator(".header h1")).to_have_text(record["title"])
    def activate(locator):
        locator.tap() if mobile else locator.click()
    def command(label):
        trigger=page.get_by_role("combobox" if mobile else "button",name="Project options",exact=True)
        expect(trigger).to_be_visible()
        if mobile:
            trigger.select_option(label=label)
        else:
            trigger.click()
            page.get_by_role("group",name="Project options",exact=True).get_by_role("button",name=label,exact=True).click()

    root=create("Project","root")
    second=create("Project","destination")
    child=create("Project","child",project_id=root["id"])
    grand=create("Project","grandchild",project_id=child["id"])
    task=create("Task","task",project_id=child["id"])
    visit(grand)
    crumbs=page.get_by_role("navigation",name="Workspace path",exact=True)
    expect(crumbs.get_by_role("button",name=root["title"],exact=True)).to_be_visible()
    expect(crumbs.get_by_role("button",name=child["title"],exact=True)).to_be_visible()
    if mobile:
        trigger=page.get_by_role("navigation",name="Primary navigation").get_by_role("button",name="Browse",exact=True)
        nav=page.locator(".browse-page")
        activate(trigger)
        expect(nav).to_have_attribute("aria-busy","false")
        group=nav.get_by_role("button",name="Projects",exact=True)
        expect(group).to_have_attribute("aria-expanded","true")
        # A saved collapsed group must still reveal the current nested project.
        activate(group)
        expect(group).to_have_attribute("aria-expanded","false")
        visit(grand)
        activate(trigger)
        expect(nav).to_have_attribute("aria-busy","false")
        expect(group).to_have_attribute("aria-expanded","true")
        expect(nav.get_by_role("button",name="Collapse "+root["title"],exact=True)).to_be_visible()
    else:
        nav=page.locator(".sidebar")
    heading=nav.locator(".project-tree-heading")
    toggle=heading.get_by_role("button",name="Collapse "+child["title"],exact=True)
    expect(toggle).to_be_visible()
    expect(heading.get_by_role("button",name=grand["title"],exact=True)).to_be_visible()
    activate(toggle)
    expect(heading.get_by_role("button",name=grand["title"],exact=True)).not_to_be_visible()
    activate(heading.get_by_role("button",name="Expand "+child["title"],exact=True))
    activate(heading.get_by_role("button",name=child["title"],exact=True))
    expect(page.locator(".header h1")).to_have_text(child["title"])
    expect(page.locator('.task-row[data-task-id="'+task["id"]+'"]')).to_be_visible()
    command("Add subproject")
    dialog=page.get_by_role("dialog",name="Create projects",exact=True)
    expect(dialog.get_by_label("Parent project",exact=True)).to_have_value(child["id"])
    new_title=prefix+" created"
    dialog.get_by_label("Title",exact=True).fill(new_title)
    activate(dialog.get_by_role("button",name="Create",exact=True))
    expect(dialog).to_have_count(0)
    created=next(item for item in core("list",{"kind":"Project","project_id":child["id"],"full":True})["items"] if item["title"]==new_title)
    assert created["project_id"]==child["id"]
    # The editor excludes the project itself and its descendants.
    command("Edit project")
    edit=page.get_by_role("dialog",name="Edit projects",exact=True)
    picker=edit.get_by_label("Parent project",exact=True)
    expect(picker.locator('option[value="'+child["id"]+'"]')).to_have_count(0)
    expect(picker.locator('option[value="'+grand["id"]+'"]')).to_have_count(0)
    expect(picker.locator('option[value="'+created["id"]+'"]')).to_have_count(0)
    picker.select_option(second["id"])
    activate(edit.get_by_role("button",name="Save changes",exact=True))
    expect(edit).to_have_count(0)
    expect(crumbs.get_by_role("button",name=second["title"],exact=True)).to_be_visible()
    assert read(child)["project_id"]==second["id"]
    assert read(grand)==grand and read(created)==created and read(task)==task
    visit(second)
    expect(page.locator(".project-view")).to_be_visible()
    expect(page.locator('.task-row[data-task-id="'+task["id"]+'"]')).to_have_count(0)
    visit(grand)
    expect(crumbs.get_by_role("button",name=second["title"],exact=True)).to_be_visible()
    page.reload()
    expect(crumbs.get_by_role("button",name=second["title"],exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    for record in (task, created, grand, child, second, root):
        latest=read(record)
        core("archive",{"id":latest["id"],"expected_revision":latest["revision"],"mutation_key":uuid.uuid4().hex})
    page.goto(url+"/lifeos#tasks")
    print("PASS nested project create, disclose, edit, task isolation and reload",flush=True)
