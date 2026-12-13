"""Private attachment UI against an isolated owner and an ephemeral local R2 bucket."""
import sys
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    for engine, width in [(pw.chromium, 1120), (pw.webkit, 375)]:
        browser = engine.launch()
        page = browser.new_page(viewport={"width": width, "height": 812}, has_touch=width < 760)
        page.set_default_timeout(8000)
        url = sys.argv[1] + "/lifeos#journal"
        page.goto(url)
        title = page.get_by_text("Synthetic study note", exact=True)
        title.click()
        panel = page.get_by_role("region", name="Attachments")
        panel.get_by_role("button", name="Attachments", exact=True).click()
        name = "тест.html"
        content = b"<script>throw new Error('test')</script>"
        upload = panel.locator("input[type=file]")
        with page.expect_response("**/api/lifeos/v1/attachment_upload") as result:
            upload.set_input_files({"name": name, "mimeType": "text/html", "buffer": content})
        assert result.value.ok, result.value.status
        link = panel.get_by_role("button", name=name, exact=True)
        expect(link).to_be_visible()
        page.reload()
        title.click()
        panel.get_by_role("button", name="Attachments", exact=True).click()
        expect(link).to_be_visible()
        with page.expect_download() as downloaded:
            link.click()
        assert downloaded.value.path().read_bytes() == content
        assert downloaded.value.suggested_filename == name
        panel.get_by_role("button", name="Remove " + name).click()
        panel.get_by_role("button", name="Delete file").click()
        expect(link).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        print("PASS private file upload, reload, binary download and removal", engine.name, flush=True)
        browser.close()
