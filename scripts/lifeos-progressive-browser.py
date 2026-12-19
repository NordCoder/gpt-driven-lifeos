"""Real UI with deliberately delayed scoped reads and synthetic data."""
import sys
import uuid
from playwright.sync_api import expect, sync_playwright


def verify_headings(page, base):
    page.goto(base + "inbox")
    expect(page.locator(".inbox-header")).to_be_visible()
    for kind in ("Area", "Project"):
        title = kind + " " + uuid.uuid4().hex[:8]
        record = page.evaluate("""async ([kind, title]) => {
            const response = await fetch('/api/lifeos/v1/create', {
                method:'POST', headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
                body: JSON.stringify({kind, title, mutation_key:crypto.randomUUID(),
                    data:{icon:'book-open', color:'blue'}})
            });
            return (await response.json()).record;
        }""", [kind, title])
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


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    try:
        verify_headings(browser.new_page(), sys.argv[1] + "/lifeos#")
    finally:
        browser.close()
