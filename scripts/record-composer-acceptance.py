"""Check shared record editor geometry, dismissal and draft safety in a synthetic workspace."""
import sys
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as playwright:
    for engine, width in ((playwright.chromium, 1280), (playwright.webkit, 320)):
        browser = engine.launch()
        page = browser.new_page(viewport={"width": width, "height": 680}, has_touch=width < 760)
        page.set_default_timeout(8000)
        page.goto(sys.argv[1] + '/lifeos#journal')
        page.get_by_role('button', name='New journal entry').click()
        dialog = page.get_by_role('dialog', name='Create journal')
        expect(dialog).to_be_visible()
        title = dialog.get_by_label('Title', exact=True)
        title.fill('Composer regression ' + engine.name)
        dialog.get_by_label('Body', exact=True).fill('Body retained after scrolling')
        assert dialog.locator('.record-composer-scroll').evaluate('(el) => getComputedStyle(el).overflowY') == 'auto'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        if width < 760:
            grip = dialog.locator('.mobile-task-grabber-area')
            expect(grip).to_be_visible()
            bounds = grip.bounding_box()
            x, y = bounds['x'] + bounds['width'] / 2, bounds['y'] + bounds['height'] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x, y + 180, steps=12)
            page.mouse.up()
            expect(dialog).to_have_count(0)
            page.get_by_role('button', name='New journal entry').click()
            dialog = page.get_by_role('dialog', name='Create journal')
            dialog.get_by_label('Title', exact=True).fill('Composer regression ' + engine.name)
            dialog.get_by_label('Body', exact=True).fill('Body retained after scrolling')
        dialog.get_by_role('button', name='Create', exact=True).click()
        expect(dialog).to_have_count(0)
        page.get_by_role('button', name='Composer regression ' + engine.name, exact=False).click()
        dialog = page.get_by_role('dialog', name='Edit journal')
        expect(dialog.get_by_label('Body', exact=True)).to_have_value('Body retained after scrolling')
        dialog.get_by_label('Title', exact=True).fill('Composer edited ' + engine.name)
        dialog.get_by_role('button', name='Save changes', exact=True).click()
        expect(dialog).to_have_count(0)
        page.reload()
        expect(page.get_by_role('button', name='Composer edited ' + engine.name, exact=False)).to_be_visible()
        print('PASS record composer create, edit, scroll and reload', engine.name, width, flush=True)
        browser.close()
