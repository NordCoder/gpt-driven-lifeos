"""Exercise the actual DndKit touch activator on task rows.

Chromium uses trusted CDP touch input. Playwright WebKit exposes no native
touch-drag API; its integration test dispatches DOM touch events instead.
"""
from playwright.sync_api import expect


def point(locator):
    box = locator.bounding_box()
    assert box, "drag target has no layout box"
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


class TaskTouch:
    def __init__(self, page, locator, engine="chromium"):
        self.page = page
        self.element = locator.element_handle()
        assert self.element
        self.session = page.context.new_cdp_session(page) if engine == "chromium" else None
        self.active = False
        self.x, self.y = point(locator)
        assert locator.evaluate("""el => {
            const r=el.getBoundingClientRect();
            const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            return el.contains(hit);
        }"""), "touch origin is covered"

    def send(self, kind, x, y):
        self.x, self.y = x, y
        ending = kind in ("End", "Cancel")
        if self.session:
            self.session.send("Input.dispatchTouchEvent", {
                "type": "touch" + kind,
                "touchPoints": [] if ending else [{"x":x, "y":y, "id":1}],
            })
        else:
            self.page.evaluate("""({el,kind,x,y,ending}) => {
                const coords={identifier:1,target:el,clientX:x,clientY:y,
                    pageX:x+scrollX,pageY:y+scrollY,screenX:x,screenY:y};
                const type='touch'+kind.toLowerCase();
                const options={bubbles:true,cancelable:true,composed:true};
                const lists=touch=>({touches:ending?[]:[touch],
                    targetTouches:ending?[]:[touch],changedTouches:[touch]});
                let touch=coords;
                let event;
                try {
                    touch=new Touch(coords);
                    event=new TouchEvent(type,{...options,...lists(touch)});
                } catch {
                    // WebKit can expose Touch/TouchEvent without allowing construction.
                    event=new Event(type,options);
                    for(const [key,value] of Object.entries(lists(touch)))
                        Object.defineProperty(event,key,{value});
                    // DndKit checks instanceof TouchEvent before reading touch lists.
                    // Plain Events must expose viewport coordinates directly.
                    Object.defineProperties(event,{
                        clientX:{value:x},clientY:{value:y}});
                }
                el.dispatchEvent(event);
            }""", {"el":self.element,"kind":kind,"x":x,"y":y,"ending":ending})

    def start(self):
        self.send("Start",self.x,self.y)
        self.active=True

    def move(self,x,y,steps=8):
        sx,sy=self.x,self.y
        for i in range(1,steps+1):
            self.send("Move",sx+(x-sx)*i/steps,sy+(y-sy)*i/steps)
            self.page.wait_for_timeout(16)

    def end(self):
        self.send("End",self.x,self.y)
        self.active=False

    def close(self):
        try:
            if self.active:
                self.send("Cancel",self.x,self.y)
        finally:
            if self.session:
                self.session.detach()
            self.element.dispose()


def long_press_drag(page, source, destination, overlay, engine="chromium"):
    touch=TaskTouch(page,source,engine)
    try:
        touch.start()
        expect(overlay).to_have_count(0)
        # The delay is intentional: it is part of the gesture contract.
        page.wait_for_timeout(350)
        expect(overlay).to_be_visible()
        touch.move(*point(destination))
        touch.end()
        expect(overlay).to_have_count(0)
    finally:
        touch.close()
