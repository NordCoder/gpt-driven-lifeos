"""Measure local browser read counts and verify cached paint under a held response."""
from collections import Counter
import json
import os
from pathlib import Path
import sys
import time
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1]
output = Path(os.environ.get("BROWSER_ARTIFACTS", "test-results/browser"))
output.mkdir(parents=True, exist_ok=True)
prefix = "/api/lifeos/v1/"

def request_key(request):
    if request.method != "POST" or prefix not in request.url:
        return None
    operation = request.url.split(prefix, 1)[1]
    if operation == "list":
        return "list:" + str(request.post_data_json.get("kind", "unspecified"))
    return operation

def counts(requests):
    return dict(sorted(Counter(requests).items()))

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_PATH"), headless=True,
        args=["--no-sandbox"],
    )
    page = browser.new_page(viewport={"width": 1360, "height": 900})
    requests = []
    timings = []

    def observe(request):
        key = request_key(request)
        if key:
            requests.append(key)

    def finished(request):
        key = request_key(request)
        if key:
            end = request.timing.get("responseEnd", -1)
            if end >= 0:
                timings.append({"source": key, "duration_ms": round(end, 2)})

    page.on("request", observe)
    page.on("requestfinished", finished)
    refresh = page.get_by_role("button", name="Refresh workspace", exact=True)
    sidebar = page.locator(".sidebar")
    report = {"environment": "synthetic local Chromium fixture", "phases": {}}

    def phase(name, start, offset):
        report["phases"][name] = {
            "elapsed_ms": round((time.monotonic() - start) * 1000, 2),
            "requests": counts(requests[offset:]),
        }

    try:
        # Install interception before cold startup so the first speculative
        # Event read cannot slip past the test. Then visit Today while it is
        # held and prove the foreground joins that request.
        held_events = []
        def intercept_events(route):
            if request_key(route.request) == "list:Event":
                held_events.append(route)
            else:
                route.continue_()
        page.route("**/api/lifeos/v1/list", intercept_events)
        start = time.monotonic()
        page.goto(url + "/lifeos#home", wait_until="domcontentloaded")
        expect(page.locator(".overview-greeting")).to_be_visible()
        expect(refresh).to_be_enabled()
        phase("cold_overview_visible", start, 0)
        expect(sidebar.get_by_role("button", name="Synthetic project", exact=True)).to_be_visible()
        phase("cold_overview_and_catalog_ready", start, 0)

        offset = len(requests)
        start = time.monotonic()
        sidebar.get_by_role("button", name="Today", exact=True).click()
        expect(page.locator(".today-page")).to_be_visible()
        expect(page.locator(".today-group").filter(has=page.get_by_role("heading",name="Tasks",exact=True))).to_be_visible()
        expect(page.get_by_text("Loading events…",exact=True)).to_be_visible()
        deadline = time.monotonic() + 5
        while not held_events and time.monotonic() < deadline:
            page.wait_for_timeout(20)
        assert len(held_events) == 1, f"Expected one held Event read, got {len(held_events)}"
        today_options=page.get_by_role("button",name="Page options",exact=True)
        expect(today_options).to_have_attribute("aria-busy","true")
        held_events.pop().continue_()
        page.unroute("**/api/lifeos/v1/list", intercept_events)
        expect(page.locator(".today-page")).to_be_visible()
        expect(today_options).not_to_have_attribute("aria-busy","true")
        phase("today", start, offset)

        # Keep the refresh in flight until the previously confirmed Overview
        # has painted. This tests ordering, not a flaky wall-clock threshold.
        held = []
        def intercept(route):
            if request_key(route.request) == "list:Task":
                held.append(route)
            else:
                route.continue_()

        page.route("**/api/lifeos/v1/list", intercept)
        return_offset = len(requests)
        start = time.monotonic()
        sidebar.get_by_role("button", name="Overview", exact=True).click()
        expect(page.locator(".overview-greeting")).to_be_visible()
        phase("cached_overview_visible", start, return_offset)
        deadline = time.monotonic() + 5
        while not held and time.monotonic() < deadline:
            page.wait_for_timeout(20)
        assert len(held) == 1, f"Expected one held Task read, got {len(held)}"
        expect(refresh).to_be_disabled()
        expect(page.locator(".overview-greeting")).to_be_visible()
        held.pop().continue_()
        expect(refresh).to_be_enabled()
        phase("cached_overview_refreshed", start, return_offset)
        page.unroute("**/api/lifeos/v1/list", intercept)

        navigation_reads = counts(requests[offset:])
        for kind in ("Area", "Goal", "Project", "Collection"):
            assert navigation_reads.get("list:" + kind, 0) == 0, navigation_reads
        assert navigation_reads.get("list:WorkspacePage", 0) == 1, navigation_reads
        assert navigation_reads.get("schema", 0) == 0, navigation_reads
        report["navigation_requests"] = navigation_reads
        report["cached_paint_before_response"] = True
        report["first_today_paint_before_events_response"] = True
        report["api_timings"] = timings
        print("PERFORMANCE:", json.dumps(report, ensure_ascii=False))
        (output / "performance.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    finally:
        browser.close()
