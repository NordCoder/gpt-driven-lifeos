"""Verify the live gesture and its non-interactive neighboring week previews."""
from datetime import date, timedelta
from playwright.sync_api import expect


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
    strip.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).not_to_have_text(initial)
    expect(root.locator(".week-slide-preview")).to_have_count(0)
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
    agenda.evaluate("el=>el.__finishWeekGesture('pointerup')")
    expect(label).to_have_text(initial)
    expect(root.locator(".week-slide-preview")).to_have_count(0)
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

    # Lock horizontally, drag slowly and drift vertically after the lock.
    # Re-checking the axis at release used to snap this back incorrectly.
    gesture(strip,-20,0,None)
    expect(root).to_have_attribute("data-week-slide","dragging")
    strip.evaluate("""async el=>{
        const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+Math.min(20,r.height/2);
        for(let step=1;step<=5;step++){
            await new Promise(resolve=>setTimeout(resolve,60));
            el.dispatchEvent(new PointerEvent('pointermove',{
                bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
                clientX:x-20-step*20,clientY:y+step*20
            }));
            const left=el.querySelector('.week-slide-current').getBoundingClientRect().left;
            if(Math.abs(left-r.left+20+step*20)>2)throw Error('Week slipped while dragging');
        }
        el.dispatchEvent(new PointerEvent('pointerup',{
            bubbles:true,pointerType:'touch',pointerId:17,isPrimary:true,
            clientX:x-120,clientY:y+100
        }));
    }""")
    expect(label).not_to_have_text(initial)
    gesture(agenda,100,0)
    expect(label).to_have_text(initial)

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
