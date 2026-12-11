"""Exercise pointer gestures through the real Week strip without requiring
a platform-specific native swipe API. Vertical and short gestures must not
change weeks; a canceled pointer is never committed."""
def assert_week_swipe(page):
    strip=page.locator(".week-day-jump")
    label=page.locator(".header [data-week-range]")
    initial=label.inner_text()
    def gesture(dx,dy,cancel=False):
        strip.evaluate("""(el, args) => {
            const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
            const fire=(type,px,py)=>el.dispatchEvent(new PointerEvent(type,{
                bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
                clientX:px,clientY:py
            }));
            fire('pointerdown',x,y);
            fire(args.cancel?'pointercancel':'pointerup',x+args.dx,y+args.dy);
        }""",{"dx":dx,"dy":dy,"cancel":cancel})
    for dx,dy,cancel in [(20,0,False),(70,100,False),(-100,0,True)]:
        gesture(dx,dy,cancel)
        assert label.inner_text()==initial
    gesture(-90,8)
    from playwright.sync_api import expect
    expect(label).not_to_have_text(initial)
    expect(page.locator(".week-view-day:visible")).to_have_count(7)
    gesture(90,-8)
    expect(label).to_have_text(initial)
