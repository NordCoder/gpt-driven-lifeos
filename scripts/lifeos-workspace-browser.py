"""Focused touch checks against the isolated fixture. The bank feed is synthetic."""

from playwright.sync_api import sync_playwright, expect
import sys

with sync_playwright() as pw:
    browser = pw.webkit.launch()
    page = browser.new_page(**pw.devices["iPhone 13"])
    page.set_default_timeout(12000)

    def visit(view):
        page.goto(sys.argv[1] + "/lifeos#" + view)

    def button(name):
        return page.get_by_role("button", name=name, exact=True).first

    def add_favorite(menu):
        control = page.get_by_label(menu, exact=True).first
        with page.expect_response("**/v1/update") as result:
            if control.evaluate("e=>e.tagName") == "SELECT":
                control.select_option(label="Add to Favorites")
            else:
                control.click()
                page.get_by_text("Add to Favorites", exact=True).click()
        assert result.value.ok

    visit("browse")
    nav = page.locator(".mobile-nav")
    expect(nav).to_be_visible()
    y = nav.bounding_box()["y"]
    page.wait_for_function("document.documentElement.scrollHeight>innerHeight")
    page.evaluate("window.scrollTo(0,document.documentElement.scrollHeight)")
    page.wait_for_function(
        "window.scrollY>0 && window.scrollY+innerHeight>=document.documentElement.scrollHeight-1"
    )
    assert abs(nav.bounding_box()["y"] - y) < 1
    print("PASS navbar at bottom")
    visit("inbox")
    button("Quick add task").tap()
    sheet = page.get_by_role("dialog", name="Create task")
    sheet.get_by_role("textbox", name="Task name").fill("Test destination")
    sheet.get_by_role("button", name="Project", exact=True).tap()
    expect(sheet.get_by_role("listbox", name="Subject", exact=True)).to_have_count(0)
    sheet.locator(".task-destinations").get_by_text("Reminders").tap()
    sheet.get_by_role("button", name="Close Project options").tap()
    sheet.get_by_role("button", name="Add task", exact=True).tap()
    expect(sheet).to_have_count(0)
    visit("reminders")
    task = page.get_by_text("Test destination", exact=True).first
    task.click()
    button("Move to").click()
    panel = page.locator('[data-mobile-field="project"]')
    panel.get_by_role("listbox", name="Area", exact=True).get_by_text(
        "Study", exact=True
    ).tap()
    subjects = panel.get_by_role("listbox", name="Subject", exact=True)
    expect(subjects).to_contain_text("Synthetic subject")
    panel.locator(".task-destinations").get_by_text("Shopping list").tap()
    expect(subjects).to_have_count(0)
    panel.get_by_role("button", name="Done").tap()
    expect(panel).to_have_count(0)
    button("Close task").tap()
    visit("shopping")
    expect(task).to_be_visible()
    print(
        "PASS first writes from Inbox, study subjects and moving a task between lists"
    )
    visit("journal")
    button("New folder").click()
    page.get_by_label("Folder name", exact=True).fill("Favourite folder")
    button("Apply").click()
    add_favorite("Folder options: Favourite folder")
    visit("favorites")
    page.get_by_text("Favourite folder", exact=True).first.click()
    expect(page.locator("[data-folder-open]").first).to_have_attribute(
        "aria-pressed", "true"
    )
    button("New note").click()
    page.get_by_placeholder("Note title").fill("Note A")
    button("Create note").click()
    editor = page.get_by_label("Note Markdown", exact=True).first
    editor.click()
    for prefix, expected in [("1. ", "1."), ("- ", "•")]:
        page.keyboard.press("Control+a")
        page.keyboard.type(prefix + "test")
        marker = editor.locator(".cm-atomic-list-marker")
        expect(marker).to_have_text(expected)
        assert marker.bounding_box()["x"] >= editor.bounding_box()["x"]
        expect(editor.locator(".cm-line")).to_have_count(1)
    print("PASS first line markdown")
    add_favorite("Document options")
    visit("favorites")
    page.get_by_text("Note A", exact=True).first.click()
    expect(editor).to_be_visible()
    print("PASS Favorite folder and note")

    def schema(route):
        response = route.fetch()
        route.fulfill(response=response, json={**response.json(), "bank_history": True})

    page.route("**/v1/schema", schema)
    page.route(
        "**/v1/bank_history",
        lambda route: route.fulfill(
            json={
                "status": "ok",
                "skipped": 0,
                "items": [
                    {
                        "kind": "Expense",
                        "reference": "1",
                        "title": "Example payment",
                        "data": {
                            "amount_minor": 900,
                            "currency": "RUB",
                            "date": "2026-03-07",
                        },
                    }
                ],
            }
        ),
    )
    visit("finance")
    page.reload()
    page.get_by_text("History", exact=True).first.click()
    page.get_by_text("Banks", exact=True).first.click()
    payment = page.get_by_text("Example payment", exact=True)
    expect(payment).to_be_visible()
    page.get_by_text("LifeOS", exact=True).last.click()
    expect(payment).to_have_count(0)
    print("PASS Bank history and separate LifeOS ledger")
    visit("favorites")
    page.locator("main").get_by_text("Synthetic project", exact=True).first.click()
    expect(page.locator(".project-view")).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    with page.expect_response("**/v1/archive") as archive:
        page.get_by_label("Project options", exact=True).select_option(
            label="Archive project"
        )
    assert archive.value.ok and archive.value.json()["record"]["archived_at"]
    expect(page.locator(".project-view")).to_have_count(0)
    print("PASS project archive from project options")
    browser.close()
