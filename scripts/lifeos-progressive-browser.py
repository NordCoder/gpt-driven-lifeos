"""Real UI with deliberately delayed scoped reads and synthetic data."""
import sys
import uuid
from playwright.sync_api import expect, sync_playwright


def core(page, operation, **args):
    if operation in ("create", "update"):
        args["mutation_key"] = uuid.uuid4().hex
    payload = page.evaluate("""async ([op,args]) => {
        const response = await fetch('/api/lifeos/v1/' + op, {
            method:'POST', headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
            body: JSON.stringify(args)
        });
        return await response.json();
    }""", [operation, args])
    assert payload["status"] == "ok", payload.get("error")
    return payload


def verify_headings(page, base):
    page.goto(base + "inbox")
    expect(page.locator(".inbox-header")).to_be_visible()
    for kind in ("Area", "Project"):
        title = kind + " " + uuid.uuid4().hex[:8]
        record = core(page, "create", kind=kind, title=title,
                      data={"icon": "book-open", "color": "blue"})["record"]
        held = []

        def intercept(route):
            args = route.request.post_data_json
            if args["kind"] == "Task" and args.get(kind.lower() + "_id") == record["id"]:
                held.append(route)
            else:
                route.continue_()

        page.route("**/api/lifeos/v1/list", intercept)
        page.goto(base + kind.lower() + ":" + record["id"])
        heading = page.locator(".page-heading-title")
        expect(heading).to_have_text(title)
        expect(heading.locator(".record-appearance")).to_have_attribute("data-icon", "book-open")
        expect(page.locator(".area-detail, .project-view")).to_have_count(0)
        expect(page.locator('.sidebar [aria-label="More"]')).to_be_visible()
        assert len(held) == 1
        held.pop().continue_()
        expect(page.locator(".area-detail, .project-view")).to_be_visible()
        expect(heading).to_have_text(title)
        page.unroute("**/api/lifeos/v1/list", intercept)
    print("PASS verified area and project names before task lists", flush=True)


def verify_area_controls(page, base):
    def item(kind, title):
        rows = core(page, "list", kind=kind, full=True, limit=50, cursor=None)["items"]
        return next(row for row in rows if row["title"] == title)

    study = item("Area", "Study")
    goal = item("Goal", "Synthetic goal")
    url = base + "area:" + study["id"]
    page.goto(url)
    area = page.locator(".area-detail")
    group = area.locator(".area-goal").filter(has_text=goal["title"])
    project = group.get_by_role("button", name="Synthetic project", exact=True)
    expect(project).to_be_visible()
    expect(group.locator(".goal-progress")).to_have_count(0)
    expect(area.locator(".study-subject-toggle")).to_have_count(1)
    expect(area.locator(".study-disclosure-tools")).to_have_count(0)
    expect(area.get_by_text("Edit area", exact=True)).to_have_count(0)
    expect(area.get_by_text("Study workspace", exact=True)).to_have_count(0)
    expect(area.get_by_role("button", name="Add subject", exact=True)).to_be_visible()
    toggle = group.get_by_role("button", name="Projects for " + goal["title"])
    toggle.press("Enter")
    expect(toggle).to_have_attribute("aria-expanded", "false")
    expect(project).to_be_hidden()
    toggle.press("Space")
    expect(project).to_be_visible()
    group.get_by_role("button", name="Open goal " + goal["title"]).click()
    expect(page.locator(".goal-page")).to_be_visible()

    # An explicit zero still carries information, unlike an unset value.
    core(page, "update", id=goal["id"], expected_revision=goal["revision"], data={"progress": 0})
    subject = item("CollectionRecord", "Synthetic subject")
    core(page, "create", kind="CollectionRecord", title="Second subject",
         collection_id=subject["collection_id"], data={"state": "В процессе"})
    page.set_viewport_size({"width": 320, "height": 640})
    page.goto(url)
    page.reload()
    expect(group.get_by_role("progressbar")).to_have_attribute("value", "0")
    expect(area.locator(".study-subject-toggle")).to_have_count(2)
    all_subjects = area.get_by_role("button", name="Expand all", exact=True)
    expect(all_subjects).to_be_visible()
    assert all_subjects.evaluate("""button => {
        const label = button.closest('.study-section-heading').querySelector('h3');
        const b = button.getBoundingClientRect(), h = label.getBoundingClientRect();
        return b.height >= 44 && h.right <= b.left && b.top <= h.top && h.bottom <= b.bottom &&
            document.documentElement.scrollWidth <= innerWidth;
    }""")
    all_subjects.click()
    expect(area.locator('.study-subject-toggle[aria-expanded="true"]')).to_have_count(2)
    area.get_by_role("button", name="Collapse all", exact=True).click()
    expect(area.locator('.study-subject-toggle[aria-expanded="false"]')).to_have_count(2)
    print("PASS area goal actions, zero progress and single or multiple subjects", flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    try:
        page = browser.new_page()
        base = sys.argv[1] + "/lifeos#"
        verify_headings(page, base)
        verify_area_controls(page, base)
    finally:
        browser.close()
