"""Geometry assertion shared by the real desktop and touch calendar acceptance."""

def assert_calendar_dot(day):
    assert day.evaluate("""el => {
        const circle=el.querySelector('[data-calendar-circle]');
        const dot=circle?.querySelector('[data-calendar-dot]');
        if (!dot) return false;
        const c=circle.getBoundingClientRect(), d=dot.getBoundingClientRect();
        const n=circle.firstElementChild.getBoundingClientRect();
        const centerX=c.left+c.width/2, centerY=c.top+c.height/2;
        const r=Math.min(c.width,c.height)/2;
        const inside=[d.left,d.right].every(x=>[d.top,d.bottom].every(y=>
            Math.hypot(x-centerX,y-centerY)<=r-1));
        const selected=el.getAttribute('aria-pressed')==='true';
        return d.width>0 && Math.abs(c.width-c.height)<1 &&
            Math.abs(d.left+d.width/2-centerX)<1 && inside &&
            n.bottom<=d.top && (!selected ||
                getComputedStyle(dot).backgroundColor===getComputedStyle(circle).color);
    }"""), "Task marker must be centered inside the circle, below the number"
