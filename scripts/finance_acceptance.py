"""Synthetic finance entry, repayment and area isolation through the shared composer."""
from playwright.sync_api import expect


def verify_finance(page, visit, activate, create, created, prefix):
    visit("finance", ".data-view")
    groups = [
        ("Recurring income", "recurring income", "FinancePlan", "monthly_income"),
        ("Expenses", "expense", "Expense", None),
        ("Income", "income", "Income", None),
        ("Recurring expenses", "recurring expense", "FinancePlan", "monthly_expense"),
        ("I owe", "debt I owe", "FinancePlan", "i_owe"),
        ("Owed to me", "debt owed to me", "FinancePlan", "owed_to_me"),
    ]
    def group(label):
        return page.get_by_role("region", name=label, exact=True)

    def add(details, title):
        label, action, kind, plan = details
        activate(group(label).get_by_role("button", name="Add "+action, exact=True))
        form = page.get_by_role("dialog")
        form.get_by_label("Title", exact=True).fill(title)
        form.get_by_label("Amount", exact=True).fill("12,34")
        form.get_by_label("Currency", exact=True).fill("usd")
        if plan:
            expect(form.get_by_label("Type", exact=True)).to_have_value(plan)
        if plan and plan.startswith("monthly"):
            form.get_by_label("First payment date", exact=True).fill("2024-01-31")
        with page.expect_response("**/api/lifeos/v1/create") as pending:
            activate(form.get_by_role("button", name="Create", exact=True))
        record = pending.value.json()["record"]
        created.append(record["id"])
        assert record["kind"] == kind and record["data"].get("plan_type") == plan
        assert record["data"]["currency"] == "USD" and record["data"]["amount_minor"] == 1234
        if plan and plan.startswith("monthly"):
            assert record["data"]["date"] == "2024-01-31"
        expect(group(label).get_by_text(title, exact=True)).to_be_visible()
        return record

    for details in groups:
        add(details, prefix+" "+details[0])
    expect(page.get_by_role("button", name="Refresh workspace", exact=True)).to_be_enabled()
    page.reload()
    for label, *_ in groups:
        expect(group(label).get_by_text(prefix+" "+label, exact=True)).to_be_visible()
    title = prefix+" I owe"
    activate(group("I owe").get_by_text(title, exact=True))
    editor = page.get_by_role("dialog")
    editor.get_by_label("Settled", exact=True).check()
    activate(editor.get_by_role("button", name="Save changes", exact=True))
    expect(group("I owe").get_by_text("Settled", exact=True)).to_be_visible()
    # Changing only the currency must preserve the amount in major units.
    income = group("Income").get_by_text(prefix+" Income", exact=True)
    activate(income)
    editor.get_by_label("Amount", exact=True).fill("42.00")
    activate(editor.get_by_role("button", name="Save changes", exact=True))
    expect(editor).to_have_count(0)
    activate(income)
    expect(editor.get_by_label("Amount", exact=True)).to_have_value("42.00")
    editor.get_by_label("Currency", exact=True).fill("JPY")
    with page.expect_response("**/api/lifeos/v1/update") as updated:
        activate(editor.get_by_role("button", name="Save changes", exact=True))
    data = updated.value.json()["record"]["data"]
    assert data["amount_minor"] == 42 and data["currency"] == "JPY"
    expect(editor).to_have_count(0)
    area = create("Area", "personal budget", {"area_view": "finance"})
    visit("area:"+area["id"], ".area-detail")
    expect(group("I owe")).to_be_visible()
    expect(group("I owe").get_by_text(title, exact=True)).to_have_count(0)
    local = add(groups[3], prefix+" rent")
    assert local["area_id"] == area["id"]
    expect(page.locator(".header .ui-spinner")).to_have_count(0)
    page.reload()
    expect(group("Recurring expenses").get_by_text(local["title"], exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS six finance groups, plan dates, exact amount, debt settlement and area scope",flush=True)
