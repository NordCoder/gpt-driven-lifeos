"""Browse cards use real rendered geometry rather than screenshot-only assertions."""
from playwright.sync_api import expect


def assert_browse_cards(page):
    browse=page.locator(".browse-page")
    expect(browse).to_be_visible()
    expect(browse).to_have_attribute("aria-busy","false")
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
    for toggle in browse.locator(".browse-group-toggle").all():
        initial=toggle.get_attribute("aria-expanded")
        for state in ("false" if initial=="true" else "true",initial):
            if page.evaluate("navigator.maxTouchPoints > 0"):
                toggle.tap()
            else:
                toggle.click()
            expect(toggle).to_have_attribute("aria-expanded",state)
            expect(toggle).to_have_css("background-color","rgba(0, 0, 0, 0)")
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")
    # Disclosure buttons must never paint their neighboring navigation rows,
    # including after a real tap on WebKit with sticky hover behavior.
    touch = page.evaluate("navigator.maxTouchPoints > 0")
    area_toggle = browse.locator(".browse-area-heading > .browse-area-toggle").first
    expect(area_toggle).to_be_visible()
    controls = [area_toggle]
    projects = browse.locator(".project-tree-heading > .project-tree-toggle:visible")
    if projects.count():
        controls.append(projects.first)
    route = page.url
    for toggle in controls:
        row = toggle.locator("..").locator(".browse-row")
        state = toggle.get_attribute("aria-expanded")
        for next_state in ("false" if state == "true" else "true", state):
            if touch:
                toggle.tap()
            else:
                toggle.hover()
                toggle.click()
            expect(toggle).to_have_attribute("aria-expanded", next_state)
            expect(toggle).to_have_css("background-color", "rgba(0, 0, 0, 0)")
            expect(row).to_have_css("background-color", "rgba(0, 0, 0, 0)")
            assert page.url == route
        if not touch and page.evaluate("matchMedia('(hover: hover) and (pointer: fine)').matches"):
            row.hover()
            expect(row).not_to_have_css("background-color", "rgba(0, 0, 0, 0)")
            toggle.hover()
            expect(row).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    print("PASS Browse disclosure leaves navigation rows unhighlighted", flush=True)


def assert_browse_creation(page):
    browse=page.locator(".browse-page")
    nav=page.locator(".mobile-nav")
    for label in ("Goals","Add goal","All goals","Synthetic goal"):
        expect(browse.get_by_role("button",name=label,exact=True)).to_have_count(0)
    for group,kind in (("Areas","area"),("Projects","project")):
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
    expect(page.locator(".header .mobile-add")).to_have_count(0)
    assert page.evaluate("!document.querySelector('.app-shell > main').inert")


def assert_browse_persistence(page):
    browse=page.locator(".browse-page")
    nav=page.locator(".mobile-nav")
    projects=browse.get_by_role("button",name="Projects",exact=True)
    expect(projects).to_have_attribute("aria-expanded","true")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","false")
    panel=browse.locator("#browse-group-projects")
    expect(panel).to_have_attribute("inert","")
    expect(panel).to_have_attribute("aria-hidden","true")
    projects.click()
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","false")
    # Use a normal tab switch, then a reload; no entity writes should occur.
    nav.get_by_role("button",name="Inbox",exact=True).click()
    expect(page.locator(".inbox-unified")).to_be_visible()
    nav.get_by_role("button",name="Browse",exact=True).click()
    expect(projects).to_have_attribute("aria-expanded","false")
    # Keep a real same-tab reload of the pushState route. Playwright 1.56's
    # WebKit crashed here (#37766, #43949); 1.57 includes the upstream fix.
    expect(browse).to_have_attribute("aria-busy","false")
    assert page.evaluate("!document.documentElement.classList.contains('mobile-sheet-open') && !document.querySelector('.app-shell > main').inert")
    before=page.evaluate("""() => {
        window.__browseReloadProbe = true;
        return performance.timeOrigin;
    }""")
    response=page.reload(wait_until="domcontentloaded")
    assert response is not None and response.ok
    assert page.url.endswith("#browse")
    assert page.evaluate("before=>performance.timeOrigin!==before && window.__browseReloadProbe===undefined",before)
    expect(browse).to_have_attribute("aria-busy","false")
    expect(projects).to_have_attribute("aria-expanded","false")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","true")
    expect(panel).not_to_have_attribute("inert","")
    expect(panel).to_have_class(__import__("re").compile(r"is-settled"))
    expect(panel.locator(":scope > .animated-disclosure-inner")).to_have_css("overflow","visible")
    position=page.evaluate("""() => {
        const root=document.scrollingElement;
        return Math.min(320,root.scrollHeight-root.clientHeight);
    }""")
    assert position>0, "Browse fixture must have scrollable content"
    page.evaluate("y=>window.scrollTo(0,y)",position)
    page.wait_for_function("y=>Math.abs(window.scrollY-y)<=2",arg=position)
    # A paint after the scroll ensures the route's scroll listener has observed it.
    page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
    nav.get_by_role("button",name="Inbox",exact=True).click()
    expect(page.locator(".inbox-unified")).to_be_visible()
    nav.get_by_role("button",name="Browse",exact=True).click()
    expect(browse).to_have_attribute("aria-busy","false")
    page.wait_for_function("y=>Math.abs(window.scrollY-y)<=2",arg=position)
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("matchMedia('(prefers-reduced-motion: reduce)').matches")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","false")
    # Even a sub-frame transition can show the old state until the next paint.
    assert panel.evaluate("""el => {
        const toMs=value=>parseFloat(value)*(value.trim().endsWith('ms')?1:1000);
        const quiet=node=>{
            const style=getComputedStyle(node);
            return [style.transitionDuration,style.transitionDelay]
                .every(list=>list.split(',').every(t=>toMs(t)===0));
        };
        return quiet(el) && quiet(el.closest('.browse-group').querySelector('.browse-group-chevron'));
    }"""), "Reduced motion must remove perceptible disclosure and chevron transitions"
    expect(panel).to_have_attribute("inert","")
    expect(panel).to_have_attribute("aria-hidden","true")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","true")
    expect(panel).to_have_class(__import__("re").compile(r"is-settled"))
    expect(panel.locator(":scope > .animated-disclosure-inner")).to_have_css("overflow","visible")
    page.emulate_media(reduced_motion="no-preference")
    page.evaluate("window.scrollTo(0,0)")
    print("PASS Browse disclosure persistence, scroll restoration and reduced motion",flush=True)
