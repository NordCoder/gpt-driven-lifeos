"""Verify the live gesture and its non-interactive neighboring week previews."""
from datetime import date, timedelta
from playwright.sync_api import expect


def day_positions(grid):
    return grid.locator(".week-view-day-head").evaluate_all(
        "days => days.map(day => day.getBoundingClientRect().top)"
    )


def assert_landing(agenda, preview):
    expect(agenda.locator(".week-slide-preview")).to_have_count(0)
    actual = day_positions(agenda.locator(".week-view-grid"))
    assert len(preview) == len(actual) == 7 and all(
        abs(before - after) < 2 for before, after in zip(preview, actual)
    ), ("Dates must stay at the same height when a swipe lands", preview, actual)


def assert_week_swipe(page):
    strip=page.locator(".week-day-jump")
    agenda=page.locator(".week-agenda-viewport")
    root=page.locator(".week-view")
    label=page.locator(".header [data-week-range]")
    initial=label.inner_text()
    initial_days=page.locator(".week-view-day time").evaluate_all("nodes=>nodes.map(n=>n.dateTime)")
    def gesture(surface,dx,dy,end="pointerup"):
        surface.evaluate("""(el, args) => {
            const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+Math.min(20,r.height/2);
            const fire=(type,px,py)=>el.dispatchEvent(new PointerEvent(type,{
                bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
                clientX:px,clientY:py
            }));
            fire('pointerdown',x,y);
            fire('pointermove',x+args.dx,y+args.dy);
            if(args.end)fire(args.end,x+args.dx,y+args.dy);
            else el.__finishWeekGesture=type=>fire(type,x+args.dx,y+args.dy);
        }""",{"dx":dx,"dy":dy,"end":end})

    for dx,dy,end in [(20,0,"pointerup"),(70,100,"pointerup"),(-100,0,"pointercancel")]:
        gesture(strip,dx,dy,end)
        expect(root).not_to_have_attribute("data-week-slide","settling")
        expect(label).to_have_text(initial)
        expect(root.locator(".week-slide-preview")).to_have_count(0)

    gesture(strip,-90,8,None)
    expect(root).to_have_attribute("data-week-slide","dragging")
    expect(label).to_have_text(initial)
    expect(root.locator(".week-slide-preview")).to_have_count(4)
    previous=agenda.locator(".week-preview-grid.is-previous")
    following=agenda.locator(".week-preview-grid.is-next")
    expect(following).to_have_attribute("inert","")
    expect(following).to_have_attribute("aria-hidden","true")
    expect(following.locator("button, [data-task-id], [id^='week-day-']")).to_have_count(0)
    next_day=(date.fromisoformat(initial_days[-1])+timedelta(days=1)).isoformat()
    previous_day=(date.fromisoformat(initial_days[0])-timedelta(days=7)).isoformat()
    expect(following.locator(".week-preview-day").first).to_have_attribute("data-day",next_day)
    expect(previous.locator(".week-preview-day").first).to_have_attribute("data-day",previous_day)
    assert agenda.evaluate("""el=>{
        const frame=el.getBoundingClientRect();
        const current=el.querySelector('.week-slide-current').getBoundingClientRect();
        const next=el.querySelector('.is-next').getBoundingClientRect();
        return current.left<frame.left-70 && next.left<frame.right-70 &&
            Math.abs(current.right-next.left)<2 &&
            document.documentElement.scrollWidth<=innerWidth+1;
    }"""),"Next week must follow the finger beside the current agenda"
    positions = day_positions(following)
    strip.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).not_to_have_text(initial)
    expect(root.locator(".week-slide-preview")).to_have_count(0)
    assert_landing(agenda, positions)
    expect(page.locator(".week-view-day:visible")).to_have_count(7)
    expect(page.locator(".week-view-day time").first).to_have_attribute("datetime",next_day)

    gesture(agenda,90,-8,None)
    expect(root).to_have_attribute("data-week-slide","dragging")
    assert agenda.evaluate("""el=>{
        const frame=el.getBoundingClientRect();
        const current=el.querySelector('.week-slide-current').getBoundingClientRect();
        const prev=el.querySelector('.is-previous').getBoundingClientRect();
        return current.left>frame.left+70 && prev.right>frame.left+70 &&
            Math.abs(prev.right-current.left)<2;
    }""")
    positions = day_positions(previous)
    agenda.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).to_have_text(initial)
    expect(root.locator(".week-slide-preview")).to_have_count(0)
    assert_landing(agenda, positions)
    assert page.locator(".week-view-day time").evaluate_all("nodes=>nodes.map(n=>n.dateTime)")==initial_days

    # A small initial wobble must not cancel an intentional diagonal swipe.
    gesture(strip,-5,12,None)
    strip.evaluate("""el=>{
        const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+Math.min(20,r.height/2);
        for (const type of ['pointermove','pointerup']) el.dispatchEvent(new PointerEvent(type,{
            bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
            clientX:x-100,clientY:y+78
        }));
    }""")
    expect(label).not_to_have_text(initial)
    gesture(agenda,100,0)
    expect(label).to_have_text(initial)

    def native_scroll_allowed(fingers=1):
        # Playwright WebKit can dispatch DOM events but has no touch-drag API.
        return strip.evaluate("""(node, count)=>{
            const move=new Event('touchmove',{bubbles:true,cancelable:true});
            Object.defineProperty(move,'touches',{value:Array(count)});
            return node.dispatchEvent(move);
        }""",fingers)

    # Lock horizontally, drag slowly and drift vertically after the lock.
    # Re-checking the axis at release used to snap this back incorrectly.
    assert native_scroll_allowed()
    gesture(strip,-20,0,None)
    expect(root).to_have_attribute("data-week-slide","dragging")
    assert not native_scroll_allowed()
    assert native_scroll_allowed(2)
    strip.evaluate("""async el=>{
        const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+Math.min(20,r.height/2);
        let phaseChanges=0;
        const observer=new MutationObserver(changes=>{phaseChanges+=changes.length});
        observer.observe(el.closest('[data-week-slide]'),{attributeFilter:['data-week-slide']});
        for(let step=1;step<=5;step++){
            await new Promise(resolve=>setTimeout(resolve,60));
            el.dispatchEvent(new PointerEvent('pointermove',{
                bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
                clientX:x-20-step*20,clientY:y+step*20
            }));
            const left=el.querySelector('.week-slide-current').getBoundingClientRect().left;
            if(Math.abs(left-r.left+20+step*20)>2)throw Error('Week slipped while dragging');
        }
        phaseChanges+=observer.takeRecords().length;
        observer.disconnect();
        if(phaseChanges)throw Error('Week drag rewrote the phase while tracking the pointer');
        el.dispatchEvent(new PointerEvent('pointerup',{
            bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
            clientX:x-120,clientY:y+100
        }));
    }""")
    expect(label).not_to_have_text(initial)
    gesture(agenda,100,0)
    expect(label).to_have_text(initial)

    assert native_scroll_allowed()

    # A new horizontal drag during settlement owns the gesture. Losing
    # capture cancels both the drag and the original pending navigation.
    strip.evaluate("""el=>{
        const fire=(type,x)=>el.dispatchEvent(new PointerEvent(type,{
            bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,clientX:x,clientY:20
        }));
        fire('pointerdown',180);
        fire('pointermove',80);
        fire('pointerup',80);
        fire('pointerdown',80);
        fire('pointermove',120);
        if(el.closest('.week-view').dataset.weekSlide!=='dragging')throw Error('Week failed to re-grab');
        fire('lostpointercapture',120);
    }""")
    expect(root.locator(".week-slide-preview")).to_have_count(0)
    expect(label).to_have_text(initial)

    # Changing animation preference during a held pointer must clear only
    # the visuals, not discard the horizontal gesture awaiting pointerup.
    gesture(strip,-90,0,None)
    expect(root).to_have_attribute("data-week-slide","dragging")
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("matchMedia('(prefers-reduced-motion: reduce)').matches")
    expect(root.locator(".week-slide-preview")).to_have_count(0)
    strip.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).not_to_have_text(initial)
    gesture(strip,90,0)
    expect(label).to_have_text(initial)

    gesture(strip,-90,0,None)
    expect(root.locator(".week-slide-preview")).to_have_count(0)
    expect(root).not_to_have_attribute("data-week-slide","dragging")
    assert strip.evaluate("""el=>{
        const current=el.querySelector('.week-slide-current');
        return Math.abs(current.getBoundingClientRect().left-el.getBoundingClientRect().left)<2 &&
            matchMedia('(prefers-reduced-motion: reduce)').matches;
    }"""),"Reduced motion must keep the current week stationary"
    strip.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).not_to_have_text(initial)
    gesture(strip,90,0)
    expect(label).to_have_text(initial)
    page.emulate_media(reduced_motion="no-preference")
    print("PASS Week finger-following previews, snap-back and reduced motion",flush=True)


def assert_week_touch_lock(page, task):
    """Use Chromium's touch pipeline so native scrolling can issue pointercancel."""
    from task_touch_gesture import TaskTouch
    week=page.locator(".week-view")
    label=page.locator(".header [data-week-range]")
    initial=label.inner_text()
    agenda=week.locator(".week-agenda-viewport")

    def hold_and_slide(origin, direction):
        start_label=label.inner_text()
        touch=TaskTouch(page,origin)
        try:
            x,y=touch.x,touch.y
            top=agenda.bounding_box()["y"]
            touch.start()
            # Lock before the browser's scroll threshold, then wait past the
            # task long-press delay. A flick cannot mask a failed slow swipe.
            touch.move(x+direction*10,y,steps=1)
            expect(week).to_have_attribute("data-week-slide","dragging")
            page.wait_for_timeout(360)
            expect(page.locator(".week-drag-overlay")).to_have_count(0)
            drift=120 if y<page.viewport_size["height"]/2 else -120
            touch.move(x+direction*10,y+drift)
            touch.move(x+direction*98,y+drift,steps=16)
            page.wait_for_timeout(160)
            expect(week).to_have_attribute("data-week-slide","dragging")
            frame=agenda.bounding_box()
            assert frame["y"] + frame["height"] >= page.viewport_size["height"] - 1, (
                "The next agenda must not be clipped at the last day of the current one", frame
            )
            if direction > 0:
                outside = week.get_by_role("button", name="Other dates", exact=True)
                expect(outside).to_have_count(1)
                assert outside.evaluate("button => Boolean(button.closest('.week-slide-current'))")
            current=agenda.locator(".week-slide-current").bounding_box()
            assert abs(frame["y"]-top)<2 and abs(current["x"]-frame["x"]-direction*98)<2
            expect(label).to_have_text(start_label)
            side = ".is-next" if direction < 0 else ".is-previous"
            positions = day_positions(agenda.locator(".week-preview-grid" + side))
            touch.end()
            expect(label).not_to_have_text(start_label)
            assert_landing(agenda, positions)
        finally:
            touch.close()

    hold_and_slide(task,-1)
    expect(label).not_to_have_text(initial)
    hold_and_slide(week.locator(".week-strip-current button").nth(3),1)
    expect(label).to_have_text(initial)
    expect(page.locator(".mobile-task-view")).to_have_count(0)
    # Starting vertically must still scroll through the days natively.
    handle=week.locator(".week-view-day-head").nth(1)
    handle.scroll_into_view_if_needed()
    touch=TaskTouch(page,handle)
    try:
        top=agenda.bounding_box()["y"]
        touch.start()
        touch.move(touch.x+4,touch.y-110,steps=12)
        page.wait_for_timeout(150)
        assert agenda.bounding_box()["y"]<top-30, "Native vertical scroll was blocked"
        touch.end()
        expect(label).to_have_text(initial)
        expect(week.locator(".week-slide-preview")).to_have_count(0)
    finally:
        touch.close()
    print("PASS Week slow touch, vertical drift, held task, reverse swipe and native scroll",flush=True)
