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
    # Reload through the browser itself after the SPA navigation has settled.
    # WebKit's Playwright Page.reload repeatedly timed out waiting for a
    # lifecycle event immediately after history.pushState. A new document
    # and ready catalog are the acceptance conditions, not that event.
    expect(browse).to_have_attribute("aria-busy","false")
    assert page.evaluate("!document.documentElement.classList.contains('mobile-sheet-open') && !document.querySelector('.app-shell > main').inert")
    page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
    before=page.evaluate("""() => {
        window.__browseReloadProbe = true;
        return performance.timeOrigin;
    }""")
    navigation=[]
    def record_navigation(response):
        if response.request.is_navigation_request():
            navigation.append((response.url,response.status))
    page.on("response",record_navigation)
    try:
        # Scheduling the native reload lets the evaluate command finish before
        # the old execution context is destroyed. No SPA remount can pass.
        page.evaluate("setTimeout(()=>location.reload(),0)")
        page.wait_for_function("""before=>performance.timeOrigin!==before &&
            window.__browseReloadProbe===undefined &&
            document.querySelector('.browse-page')?.getAttribute('aria-busy')==='false'""",arg=before,timeout=30000)
        assert page.url.endswith("#browse")
        assert any(status==200 or status==304 for _,status in navigation),navigation
    except Exception:
        print("Browse reload navigation responses:",navigation,flush=True)
        raise
    finally:
        page.remove_listener("response",record_navigation)
    expect(browse).to_have_attribute("aria-busy","false")
    expect(projects).to_have_attribute("aria-expanded","false")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","true")
    expect(panel).not_to_have_attribute("inert","")
    expect(panel).to_have_class(__import__("re").compile(r"is-settled"))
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
    # Shared accessibility CSS intentionally uses 0.01ms !important.
    # Require both duration and delay to be imperceptible, in actual CSS units.
    assert panel.evaluate("""el => {
        const toMs=value=>parseFloat(value)*(value.trim().endsWith('ms')?1:1000);
        const quiet=node=>{
            const style=getComputedStyle(node);
            return [style.transitionDuration,style.transitionDelay]
                .every(list=>list.split(',').every(t=>toMs(t)<=0.1));
        };
        return quiet(el) && quiet(el.closest('.browse-group').querySelector('.browse-group-chevron'));
    }"""), "Reduced motion must remove perceptible disclosure and chevron transitions"
    expect(panel).to_have_attribute("inert","")
    expect(panel).to_have_attribute("aria-hidden","true")
    projects.click()
    expect(projects).to_have_attribute("aria-expanded","true")
    expect(panel).to_have_class(__import__("re").compile(r"is-settled"))
    page.emulate_media(reduced_motion="no-preference")
    page.evaluate("window.scrollTo(0,0)")
    print("PASS Browse disclosure persistence, scroll restoration and reduced motion",flush=True)
