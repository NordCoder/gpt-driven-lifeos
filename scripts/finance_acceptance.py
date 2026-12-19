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

    def show(view):
        button=page.get_by_role("group", name="Finance view").get_by_role("button", name=view, exact=True)
        if button.get_attribute("aria-pressed") != "true":
            activate(button)
        expect(button).to_have_attribute("aria-pressed","true")

    def parameter(form,label):
        activate(form.get_by_role("button",name=label,exact=True))
        return form.get_by_role("group",name=label,exact=True)
    def add(details, title):
        label, action, kind, plan = details
        show("Overview" if plan else "History")
        section = group(label if plan else "Operation history")
        activate(section.get_by_role("button", name="Add "+action, exact=True))
        form = page.get_by_role("dialog")
        form.get_by_label("Title", exact=True).fill(title)
        parameter(form,"Amount").get_by_role("textbox",name="Amount").fill("12,34")
        parameter(form,"Currency").get_by_role("textbox",name="Currency").fill("usd")
        if plan:
            expect(parameter(form,"Type").get_by_role("button",name=label,exact=True)).to_have_attribute("aria-pressed","true")
        if plan and plan.startswith("monthly"):
            parameter(form,"First payment date").locator("input").fill("2024-01-31")
        with page.expect_response("**/api/lifeos/v1/create") as pending:
            activate(form.get_by_role("button", name="Create", exact=True))
        record = pending.value.json()["record"]
        created.append(record["id"])
        assert record["kind"] == kind and record["data"].get("plan_type") == plan
        assert record["data"]["currency"] == "USD" and record["data"]["amount_minor"] == 1234
        if plan and plan.startswith("monthly"):
            assert record["data"]["date"] == "2024-01-31"
        expect(section.get_by_text(title, exact=True)).to_be_visible()
        return record

    balance = page.get_by_role("button").filter(has=page.get_by_text("Estimated Balance", exact=True))
    def verify_balance(area_id=None):
        expect(balance).to_contain_text("—")
        activate(balance)
        form = page.get_by_role("dialog")
        form.get_by_label("Amount",exact=True).fill("12 345,67")
        activate(form.get_by_role("button",name="Change sign"))
        with page.expect_response("**/api/lifeos/v1/create") as sent:
            activate(form.get_by_role("button", name="Create", exact=True))
        metric = sent.value.json()["record"]
        created.append(metric["id"])
        assert metric.get("area_id") == area_id
        assert metric["kind"]=="Metric" and metric["data"]["value"]==-12345.67 and metric["data"]["unit"]=="RUB"
        expect(balance).to_contain_text("-12 345,67")
        activate(balance)
        form.get_by_label("Amount",exact=True).fill("0")
        with page.expect_response("**/api/lifeos/v1/update") as sent:
            activate(form.get_by_role("button",name="Save changes",exact=True))
        updated_metric=sent.value.json()["record"]
        assert updated_metric["id"]==metric["id"] and updated_metric["data"]["value"]==0 and updated_metric["revision"]==metric["revision"]+1
        expect(balance).to_contain_text("0,00")

    verify_balance()
    for retired in ("Expenses", "Income"):
        expect(group(retired)).to_have_count(0)
    for details in groups:
        add(details, prefix+" "+details[0])
    expect(page.get_by_role("button", name="Refresh workspace", exact=True)).to_be_enabled()
    page.reload()
    expect(balance).to_contain_text("0,00")
    for label, _, _, plan in groups:
        if plan:
            expect(group(label).get_by_text(prefix+" "+label, exact=True)).to_be_visible()
        else:
            expect(page.get_by_text(prefix+" "+label,exact=True)).to_have_count(0)
    create("FinancePlan","Service",dict(plan_type="monthly_expense",currency="RUB",
           amount_minor=4572000,date="2026-03-05"))
    page.reload()
    expenses = group("Recurring expenses")
    expect(expenses.get_by_text(prefix+" Service", exact=True)).to_be_visible()
    toggle = expenses.locator("button[aria-expanded]")
    activate(toggle)
    expect(toggle).to_have_attribute("aria-expanded", "false")
    expect(toggle).to_contain_text("12,34")
    expect(toggle).to_contain_text("45 720,00")
    assert toggle.evaluate("""el => {
        const texts = [...el.querySelectorAll('span')].filter(s => !s.childElementCount);
        return texts.length >= 2 && texts.every(s => s.clientWidth >= s.scrollWidth - 1 &&
            s.clientHeight < 2 * parseFloat(getComputedStyle(s).fontSize));
    }"""), "Keep each currency on its own unbroken line"
    activate(toggle)
    expect(expenses.get_by_text(prefix+" Service", exact=True)).to_be_visible()
    title = prefix+" I owe"
    activate(group("I owe").get_by_text(title, exact=True))
    editor = page.get_by_role("dialog")
    editor.get_by_label("Settled", exact=True).check()
    activate(editor.get_by_role("button", name="Save changes", exact=True))
    expect(group("I owe").get_by_role("button").filter(has=page.get_by_text(title,exact=True)).get_by_text("Settled", exact=True)).to_be_visible()
    # Changing only the currency must preserve the amount in major units.
    show("History")
    history = group("Operation history")
    expect(history.get_by_text(prefix+" Expenses", exact=True)).to_be_visible()
    income = history.get_by_text(prefix+" Income", exact=True)
    activate(income)
    parameter(editor,"Amount").get_by_role("textbox",name="Amount").fill("42.00")
    activate(editor.get_by_role("button", name="Save changes", exact=True))
    expect(editor).to_have_count(0)
    activate(income)
    expect(parameter(editor,"Amount").get_by_role("textbox",name="Amount")).to_have_value("42.00")
    parameter(editor,"Currency").get_by_role("textbox",name="Currency").fill("JPY")
    with page.expect_response("**/api/lifeos/v1/update") as updated:
        activate(editor.get_by_role("button", name="Save changes", exact=True))
    data = updated.value.json()["record"]["data"]
    assert data["amount_minor"] == 42 and data["currency"] == "JPY"
    expect(editor).to_have_count(0)
    show("Overview")
    activate(group("Recurring income").get_by_role("button",name="Add recurring income"))
    editor.get_by_label("Title",exact=True).fill("Урок 1 270,55 евро каждые 2 недели")
    expect(editor.get_by_role("button",name="Currency",exact=True)).to_contain_text("EUR")
    expect(editor.get_by_role("button",name="Amount",exact=True)).to_contain_text("1270,55")
    expect(editor.get_by_role("button",name="Repeat",exact=True)).to_contain_text("2 weeks")
    with page.expect_response("**/api/lifeos/v1/create") as sent:
        activate(editor.get_by_role("button",name="Create",exact=True))
    row=sent.value.json()["record"]
    created.append(row["id"])
    assert row["title"]=="Урок" and row["data"]["amount_minor"]==127055
    assert row["data"]["recurrence"]["unit"]=="week" and row["data"]["recurrence"]["interval"]==2
    expect(editor).to_have_count(0)
    area = create("Area", "personal budget", {"area_view": "finance"})
    visit("area:"+area["id"], ".area-detail")
    expect(group("I owe")).to_be_visible()
    expect(group("I owe").get_by_text(title, exact=True)).to_have_count(0)
    verify_balance(area["id"])
    manual = add(groups[1], prefix+" local expense")
    assert manual["area_id"] == area["id"]
    local = add(groups[3], prefix+" rent")
    assert local["area_id"] == area["id"]
    expect(page.locator(".header .ui-spinner")).to_have_count(0)
    page.reload()
    expect(group("Recurring expenses").get_by_text(local["title"], exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS four plan groups, manual history, exact amount, debt settlement and area scope",flush=True)
    # Preview a local statement before sending only selected operations to Core.
    activate(page.get_by_role("button",name="Import",exact=True))
    importer=page.get_by_role("dialog",name="Import operations")
    expect(importer).to_be_visible()
    assert importer.evaluate('''panel => panel.querySelector(".modal-close").getBoundingClientRect().bottom
      <= panel.querySelector("select").getBoundingClientRect().top''')
    filename=prefix+" statement"
    content="Дата операции;Описание;Сумма;Валюта;ID\n04.03.2026;"+filename+";-110,50;RUB;"+local["id"]
    with page.expect_file_chooser() as picker:
        activate(importer.get_by_role("button",name="Choose statement"))
    picker.value.set_files({"name":"statement.csv","mimeType":"text/csv","buffer":content.encode()})
    expect(importer.get_by_text(filename,exact=True)).to_be_visible()
    assert importer.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    with page.expect_response("**/api/lifeos/v1/create") as imported:
        activate(importer.get_by_role("button",name="Import 1"))
    transaction=imported.value.json()["record"]
    created.append(transaction["id"])
    assert transaction["area_id"]==area["id"] and transaction["data"]["amount_minor"]==11050
    expect(importer).to_have_count(0)
    activate(page.get_by_role("button",name="History",exact=True))
    history=page.get_by_role("region",name="Operation history")
    expect(history.get_by_text(filename,exact=True)).to_be_visible()
    expect(history.get_by_text(local["title"],exact=True)).to_have_count(0)
    print("PASS statement preview, amount, history and area scope",flush=True)

    # Keep the initial bounded query, then request the next page only when
    # asked. A failed next page must preserve the current rows and cursor.
    calls=[]
    def paged_expenses(route):
        args=route.request.post_data_json
        if args.get("kind")!="Expense" or args.get("area_id")!=area["id"]:
            return route.continue_()
        start=int(args.get("cursor") or 0)
        calls.append(start)
        if start==250 and calls.count(250)==1:
            return route.fulfill(status=503,json={"status":"error","error":{"code":"DATABASE_UNAVAILABLE"}})
        rows=[{**transaction, "id":"los_"+format(n,"032x"), "title":"Expense "+str(n),
               "data":{**transaction["data"],"date":"2026-03-05" if n==250 else "2026-03-04"}}
              for n in range(start,min(251,start+args["limit"]))]
        route.fulfill(json={"status":"ok","items":rows,"next_cursor":str(start+len(rows)) if start+len(rows)<251 else None})
    pattern="**/api/lifeos/v1/list"
    page.route(pattern,paged_expenses)
    try:
        page.reload()
        activate(page.get_by_role("button",name="History",exact=True))
        more=history.get_by_role("button",name="Load more history",exact=True)
        expect(more).to_be_visible()
        assert calls==[0,50,100,150,200],calls
        activate(more)
        expect(history.get_by_role("alert")).to_be_visible()
        expect(history.get_by_text("Expense 0",exact=True)).to_be_visible()
        day = history.locator('h2 time[datetime="2026-03-04"]')
        expect(day).to_have_count(1)
        activate(more)
        expect(history.get_by_text("Expense 250",exact=True)).to_be_visible()
        expect(day).to_have_count(1)
        expect(history.locator('h2 time').first).to_have_attribute("datetime","2026-03-05")
        expect(more).to_have_count(0)
        assert calls[-2:]==[250,250]
    finally:
        page.unroute(pattern,paged_expenses)
    print("PASS additional operation history retains scope and retries the same page",flush=True)
