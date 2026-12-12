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
    areas=browse.locator("details.browse-group").filter(has=page.get_by_role("heading",name="Areas",exact=True))
    summary=areas.locator("summary")
    expect(areas).to_have_attribute("open","")
    summary.click()
    expect(areas).not_to_have_attribute("open","")
    summary.click()
    expect(areas).to_have_attribute("open","")
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")
