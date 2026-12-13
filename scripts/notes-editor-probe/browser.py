"""Isolated package probe, not production acceptance or a dependency installer."""
import base64
import functools
import http.server
from pathlib import Path
import secrets
import sys
import threading
from playwright.sync_api import sync_playwright, expect

site = Path(sys.argv[1]).resolve()

class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/":
            nonce = secrets.token_urlsafe(24)
            policy = (
                "default-src 'none'; script-src 'self'; style-src 'self' 'nonce-" + nonce +
                "'; connect-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; "
                "form-action 'none'; frame-ancestors 'none'; object-src 'none'"
            )
            body = (
                '<!doctype html><html><head><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width,initial-scale=1">'
                '<meta name="notes-style-nonce" content="' + nonce + '">'
                '<link rel="stylesheet" href="/editor.css">'
                '<script type="module" src="/editor.mjs"></script></head>'
                '<body><div id="root"></div></body></html>'
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Security-Policy", policy)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/probe-image.png":
            body = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=")
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(site)))
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
url = "http://127.0.0.1:" + str(server.server_port)

def assert_inert_editor_dom(page):
    # CodeMirror uses src-less img.cm-widgetBuffer nodes as caret boundaries.
    # See https://discuss.codemirror.net/t/widget-placement/8833 .
    # Allow exactly those inert nodes, never any resource-bearing element.
    unsafe = page.locator(".cm-editor").evaluate("""el => {
        return [...el.querySelectorAll('img, script, iframe, object, embed, video, audio, source, link')]
            .filter(node => !(node.tagName === 'IMG' &&
                node.classList.contains('cm-widgetBuffer') &&
                !node.hasAttribute('src') && !node.hasAttribute('srcset') &&
                [...node.attributes].every(a => ['class','aria-hidden','contenteditable','draggable','alt','role'].includes(a.name))))
            .map(node => node.outerHTML.slice(0, 300));
    }""")
    assert not unsafe, unsafe
    assert not page.evaluate("Boolean(window.__unexpectedExecution)")


def inspect(browser, width, table_mode=False):
    page = browser.new_page(viewport={"width": width, "height": 680}, has_touch=width < 760)
    errors, requests, external = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: requests.append(request.url))
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url + "/") else
               (external.append(route.request.url), route.abort()))
    page.add_init_script("""
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', event => {
            window.__csp.push(event.violatedDirective + ': ' + event.blockedURI);
        });
    """)
    try:
        page.goto(url + ("/?tables=1" if table_mode else "/"))
        page.wait_for_function("window.notesProbe !== undefined")
        expect(page.locator(".cm-content")).to_be_visible()
        original = page.evaluate("notesProbe.initial")
        assert page.evaluate("notesProbe.source()") == original
        if table_mode:
            expect(page.locator(".cm-atomic-table table")).to_be_attached()
            # This harmless same-origin URL deliberately reveals an automatic
            # fetch capability in the upstream table widget. It must not be
            # included in production until a safe image policy is available.
            expect(page.locator(".cm-atomic-table-cell-image")).to_be_attached()
            print("BLOCKER: upstream table widget creates image elements from Markdown", width, flush=True)
        else:
            expect(page.locator(".cm-atomic-h1")).to_be_attached()
            expect(page.locator(".cm-atomic-strong")).to_be_attached()
            expect(page.locator(".cm-atomic-task-checkbox")).to_be_attached()
            assert_inert_editor_dom(page)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            # Exercise the actual editor input, not a React textarea mock.
            page.evaluate("notesProbe.end()")
            page.keyboard.insert_text(" Кириллица")
            expect_source = original + " Кириллица"
            assert page.evaluate("notesProbe.source()") == expect_source
            assert page.evaluate("notesProbe.changes().at(-1)") == expect_source
            page.evaluate("notesProbe.undo()")
            assert page.evaluate("notesProbe.source()") == original
            page.evaluate("notesProbe.live(false)")
            expect(page.locator(".cm-atomic-h1")).to_have_count(0)
            assert page.evaluate("notesProbe.source()") == original
            page.evaluate("notesProbe.live(true)")
            expect(page.locator(".cm-atomic-h1")).to_be_attached()
            assert page.evaluate("notesProbe.source()") == original
            assert_inert_editor_dom(page)
            assert all(request in {url + "/", url + "/editor.mjs", url + "/editor.css"} for request in requests), requests
        assert not errors, errors
        assert not external, external
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert not page.evaluate("window.__csp"), page.evaluate("window.__csp")
        assert page.evaluate("""() => [...document.querySelectorAll('style')]
            .every(node => node.nonce === document.querySelector('meta[name="notes-style-nonce"]').content)""")
        print("PASS candidate", browser.browser_type.name, width, "table-risk" if table_mode else "safe-inline", flush=True)
    finally:
        page.close()

try:
    with sync_playwright() as playwright:
        for engine in (playwright.chromium, playwright.webkit):
            browser = engine.launch()
            try:
                for width in (1280, 390, 320):
                    inspect(browser, width)
                inspect(browser, 390, table_mode=True)
            finally:
                browser.close()
finally:
    server.shutdown()
    server.server_close()
