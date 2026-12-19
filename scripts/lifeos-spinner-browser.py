"""Loading indicators in the actual built UI, against synthetic Core only."""
import asyncio
import os
import sys
import traceback
import uuid
from contextlib import asynccontextmanager

from playwright.async_api import async_playwright, expect

URL = sys.argv[1]
API = "**/api/lifeos/v1/"


async def core(page, operation, args):
    result = await page.evaluate("""async ({operation,args}) => {
        const response = await fetch('/api/lifeos/v1/' + operation, {
            method:'POST', credentials:'same-origin',
            headers:{'Content-Type':'application/json','X-LifeOS-Client':'1'},
            body:JSON.stringify(args)
        });
        return response.json();
    }""", {"operation": operation, "args": args})
    assert result["status"] == "ok", result
    return result


@asynccontextmanager
async def held(page, operation, predicate, outcome="ok"):
    started, release, finished = asyncio.Event(), asyncio.Event(), asyncio.Event()
    calls = []

    async def handler(route):
        args = route.request.post_data_json
        if not predicate(args):
            await route.continue_()
            return
        calls.append(args)
        started.set()
        try:
            await release.wait()
            if outcome == "unknown":
                assert (await (await route.fetch()).json())["status"] == "ok"
                await route.fulfill(status=200, json={"unexpected": True})
            elif outcome == "error":
                await route.fulfill(status=400, json={
                    "status": "error", "error": {"code": "TEST_REJECTED"}
                })
            else:
                await route.continue_()
        finally:
            finished.set()

    await page.route(API + operation, handler)
    try:
        yield started, release, calls
    finally:
        release.set()
        if started.is_set():
            await asyncio.wait_for(finished.wait(), 10)
        await page.unroute(API + operation, handler)


async def ring(locator, reduced=False):
    await expect(locator).to_be_visible()
    # A mobile keyboard/focus transition may briefly move the sheet after submit.
    # Wait for the ring itself to settle inside the viewport; do not scroll it into view.
    style = await locator.evaluate("""async el => {
        const deadline = performance.now() + 1500;
        let result;
        do {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        let opacity = 1;
        for (let p = el; p; p = p.parentElement) {
            const c = getComputedStyle(p);
            if (c.display === 'none' || c.visibility !== 'visible') opacity = 0;
            opacity *= Number(c.opacity);
        }
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const stack = document.elementsFromPoint(x, y), hit = stack[0];
        const button = el.closest('button');
        const viewport = visualViewport;
        let within = r.left >= (viewport?.offsetLeft || 0) - 1 &&
            r.top >= (viewport?.offsetTop || 0) - 1 &&
            r.right <= (viewport?.offsetLeft || 0) + (viewport?.width || innerWidth) + 1 &&
            r.bottom <= (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) + 1;
        for (let p = el.parentElement; p; p = p.parentElement) {
            const c = getComputedStyle(p), b = p.getBoundingClientRect();
            if (['hidden', 'clip', 'scroll', 'auto'].includes(c.overflowX))
                within = within && r.left >= b.left - 1 && r.right <= b.right + 1;
            if (['hidden', 'clip', 'scroll', 'auto'].includes(c.overflowY))
                within = within && r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
        }
        result = {width:r.width, height:r.height, opacity, within,
            hitNode: hit?.tagName + ':' + hit?.className,
            hitStack: stack.slice(0, 5).map(node => node.tagName + ':' + node.className),
            x:r.x, y:r.y, viewportHeight:visualViewport?.height, viewportTop:visualViewport?.offsetTop,
            visibleBorder: parseFloat(s.borderTopWidth) > 0 &&
                s.borderTopColor !== 'transparent' && s.borderTopColor !== 'rgba(0, 0, 0, 0)',
            transparentEdge: [s.borderRightColor,s.borderBottomColor].some(
                c => c === 'transparent' || c === 'rgba(0, 0, 0, 0)'),
            background:s.backgroundColor, animation:s.animationName,
            // Disabled native controls may be skipped by WebKit hit testing.
            // Require their own containing surface, never an unrelated overlay.
            hit: Boolean(hit && (el.contains(hit) || button?.contains(hit) ||
                (button?.disabled && hit === button.parentElement)))};
        } while ((!result.hit || !result.within || result.opacity < .9) && performance.now() < deadline);
        return result;
    }""")
    # Rotation may enlarge the axis-aligned bounding box, not the actual ring.
    assert 10 <= style["width"] <= 36 and 10 <= style["height"] <= 36, style
    assert style["opacity"] >= .9 and style["visibleBorder"], style
    assert style["transparentEdge"] and style["hit"] and style["within"], style
    assert style["background"] in ("transparent", "rgba(0, 0, 0, 0)"), style
    assert style["animation"] == ("none" if reduced else "ui-spinner-turn"), style


async def scenario(browser, name, mobile, reduced=False):
    context = await browser.new_context(
        viewport={"width": 390, "height": 844} if mobile else {"width": 1440, "height": 900},
        is_mobile=mobile, has_touch=mobile, reduced_motion="reduce" if reduced else "no-preference",
        timezone_id="UTC",
    )
    page = await context.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    prefix = "Spinner " + uuid.uuid4().hex[:8]

    async def press(locator):
        if mobile:
            await locator.tap()
        else:
            await locator.click()

    async def open_composer():
        if mobile:
            await press(page.get_by_role("button",name="Quick add task",exact=True))
        else:
            await page.locator("body").click(position={"x": 1, "y": 1})
            await page.keyboard.press("q")
        editor = page.get_by_role("dialog", name="Create task", exact=True)
        await expect(editor).to_be_visible()
        return editor

    try:
        await page.goto(URL + "/lifeos#inbox")
        await expect(page.locator(".inbox-unified")).to_be_visible()
        areas = await core(page, "list", {"kind": "Area", "full": True, "limit": 50})
        study = next(row for row in areas["items"] if row["title"] == "Study")
        await page.goto(URL + "/lifeos#area:" + study["id"])
        toggle = page.locator(".study-subject-toggle")
        await expect(toggle).to_be_visible()
        heading = page.locator(".study-subject-heading")
        spinner = heading.locator(".ui-spinner")
        for outcome in ("error", "ok"):
            async with held(page, "list", lambda a: a.get("kind") == "Task" and a.get("subject_id"), outcome) as (started, release, calls):
                if outcome == "error":
                    await press(toggle)
                else:
                    await press(page.locator(".study-partial").get_by_role("button", name="Retry Synthetic subject", exact=True))
                await asyncio.wait_for(started.wait(), 10)
                await ring(spinner, reduced)
                await expect(heading).to_have_attribute("aria-busy", "true")
                release.set()
                await expect(spinner).to_have_count(0)
            if outcome == "error":
                await expect(page.get_by_text("Subject data could not be refreshed:", exact=False)).to_be_visible()
        await expect(page.get_by_text("Synthetic study task", exact=True)).to_be_visible()
        print("PASS Study slow read, failure, retry", name, flush=True)

        await page.goto(URL + "/lifeos#inbox")
        await expect(page.locator(".inbox-unified")).to_be_visible()
        editor = await open_composer()
        title = editor.get_by_role("textbox", name="Task name", exact=True)
        await title.fill(prefix)
        submit = editor.get_by_role("button", name="Add task", exact=True)
        before = await submit.bounding_box()
        async with held(page, "create", lambda a: a.get("title") == prefix, "unknown") as (started, release, first):
            await press(submit)
            await asyncio.wait_for(started.wait(), 10)
            await ring(submit.locator(".ui-spinner"), reduced)
            await expect(submit).to_be_disabled()
            await expect(submit).to_have_attribute("aria-busy", "true")
            during = await submit.bounding_box()
            assert abs(before["width"] - during["width"]) <= 1, (before, during)
            assert abs(before["height"] - during["height"]) <= 1, (before, during)
            release.set()
            retry = editor.get_by_role("button", name="Retry request", exact=True)
            await expect(retry).to_be_enabled()
            await expect(editor.locator(".ui-spinner")).to_have_count(0)
        retry_before = await retry.bounding_box()
        async with held(page, "create", lambda a: a.get("title") == prefix) as (started, release, second):
            await press(retry)
            await asyncio.wait_for(started.wait(), 10)
            await ring(editor.locator("button[type=submit] .ui-spinner"), reduced)
            retry_during = await retry.bounding_box()
            assert abs(retry_before["width"] - retry_during["width"]) <= 1, (retry_before, retry_during)
            release.set()
            await expect(editor).to_have_count(0)
        assert len(first) == len(second) == 1 and first[0] == second[0], (first, second)
        records = await core(page, "list", {"kind": "Task", "query": prefix, "full": True, "limit": 50})
        matching = [row for row in records["items"] if row["title"] == prefix]
        assert len(matching) == 1
        task = matching[0]
        print("PASS slow create, stable button, unknown outcome, exact retry", name, flush=True)

        row = page.locator('.task-row[data-task-id="' + task["id"] + '"]')
        await press(row.get_by_role("button", name=prefix, exact=True))
        detail = page.locator(".mobile-task-view")
        await expect(detail).to_be_visible()
        complete = detail.get_by_role("button", name="Complete " + prefix, exact=True)
        async with held(page, "complete_tree", lambda a: a.get("id") == task["id"]) as (started, release, calls):
            await press(complete)
            await asyncio.wait_for(started.wait(), 10)
            await ring(detail.locator(".mobile-task-view-title .mobile-task-check .ui-spinner"), reduced)
            release.set()
            reopen = detail.get_by_role("button", name="Reopen " + prefix, exact=True)
            await expect(reopen).to_be_visible()
        reads = []

        def observe_context(request):
            if request.url.endswith("/v1/list") and request.post_data_json.get("task_context_id") == task["id"]:
                reads.append(request)

        page.on("request", observe_context)
        async with held(page, "update", lambda a: a.get("id") == task["id"]) as (started, release, calls):
            await press(reopen)
            await asyncio.wait_for(started.wait(), 10)
            await ring(detail.locator(".mobile-task-view-title .mobile-task-check .ui-spinner"), reduced)
            assert reads == [], "Task details requested before the write finished"
            release.set()
            await expect(complete).to_be_visible()
        page.remove_listener("request", observe_context)
        assert len(reads) == 1, "Reopening must refresh task details exactly once"
        await expect(detail.locator(".mobile-task-view-title .ui-spinner")).to_have_count(0)
        await press(detail.get_by_role("button", name="Edit task name", exact=True))
        name_field = page.locator(".mobile-task-field[data-mobile-field=title]" if mobile else ".desktop-task-field[data-desktop-field=title]")
        name_input = name_field.get_by_role("textbox", name="Task name", exact=True)
        await name_input.fill(prefix + " renamed")
        save = name_field.get_by_role("button", name="Save", exact=True)
        for outcome in ("error", "ok"):
            async with held(page, "update", lambda a: a.get("id") == task["id"] and a.get("title") == prefix + " renamed", outcome) as (started, release, calls):
                await press(save)
                await asyncio.wait_for(started.wait(), 10)
                await ring(save.locator(".ui-spinner"), reduced)
                release.set()
                await expect(name_field.locator(".ui-spinner")).to_have_count(0)
            if outcome == "error":
                await expect(name_field.get_by_text("TEST_REJECTED", exact=True)).to_be_visible()
                await expect(save).to_be_enabled()
        await expect(detail.get_by_role("button", name="Edit task name", exact=True)).to_have_text(prefix + " renamed")
        assert not errors, errors
        print("PASS completion and reopening rings", name, flush=True)
    finally:
        await context.close()


async def main():
    failures = []
    async with async_playwright() as pw:
        for engine, modes in (
            ("chromium", [("Chromium Touch", True, False), ("Chromium Desktop", False, False)]),
            ("webkit", [("WebKit Touch", True, False), ("WebKit Touch reduced motion", True, True)]),
        ):
            options = {"headless": True}
            if engine == "chromium":
                options.update(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
            browser = await getattr(pw, engine).launch(**options)
            try:
                for name, mobile, reduced in modes:
                    try:
                        await scenario(browser, name, mobile, reduced)
                    except Exception:
                        failures.append(name)
                        traceback.print_exc()
            finally:
                await browser.close()
    assert not failures, failures


asyncio.run(main())
