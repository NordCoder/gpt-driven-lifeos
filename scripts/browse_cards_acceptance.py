"""Browse cards use real rendered geometry rather than screenshot-only assertions."""
from playwright.sync_api import expect


def assert_browse_cards(page):
    browse=page.locator(".browse-page")
    expect(browse).to_be_visible()
    assert browse.evaluate("""el => {
        const cards=[...el.querySelectorAll('.browse-card')].filter(n=>n.getClientRects().length);
        const rows=[...el.querySelectorAll('.browse-quick .browse-row')];
        return cards.length>=3 && rows.length>=4 &&
            cards.every(card=>parseFloat(getComputedStyle(card).borderTopLeftRadius)>=16 &&
                card.scrollWidth<=card.clientWidth+1) &&
            rows.every(row=>row.getBoundingClientRect().height>=44 &&
                Math.abs(row.querySelector('.browse-icon').getBoundingClientRect().left-
                    rows[0].querySelector('.browse-icon').getBoundingClientRect().left)<1) &&
            el.scrollWidth<=el.clientWidth+1;
    }"""), "Browse groups must fit, be rounded and align their touch rows"
    areas=browse.get_by_role("button",name="Areas",exact=True)
    expect(areas).to_have_attribute("aria-expanded","true")
    areas.click()
    expect(areas).to_have_attribute("aria-expanded","false")
    areas.click()
    expect(areas).to_have_attribute("aria-expanded","true")
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")


def assert_browse_creation(page):
    browse=page.locator(".browse-page")
    nav=page.locator(".mobile-nav")
    for group,kind in (("Areas","area"),("Projects","project"),("Goals","goal")):
        toggle=browse.get_by_role("button",name=group,exact=True)
        expect(toggle).to_have_attribute("aria-expanded","true")
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded","false")
        browse.get_by_role("button",name="Add "+kind,exact=True).click()
        editor=page.get_by_role("dialog",name="Create "+group.lower(),exact=True)
        expect(editor).to_be_visible()
        expect(editor.get_by_label("Title",exact=True)).to_be_focused()
        editor.get_by_label("Title",exact=True).fill("Discarded Browse draft "+kind)
        editor.get_by_role("button",name="Cancel",exact=True).click()
        expect(editor).to_have_count(0)
        expect(toggle).to_have_attribute("aria-expanded","true")
        expect(browse.get_by_text("Discarded Browse draft "+kind,exact=True)).to_have_count(0)
        assert page.url.endswith("#browse")
    expect(nav.locator(".mobile-add")).to_be_visible()
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")
