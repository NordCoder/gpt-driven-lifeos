"""Regression coverage for native editing and the decorative intent mirror."""
from playwright.sync_api import expect


def verify_title_caret(page, form, mobile=False):
    title = form.get_by_role("textbox", name="Task name", exact=True)
    mirror = form.locator(".quick-add-highlight")
    title.fill("Alpha tomorrow tail")
    expect(mirror.locator("mark")).to_have_count(1)
    expect(title).to_be_focused()

    # Real browser editing, rather than assigning the entire controlled value.
    title.evaluate("el=>el.setSelectionRange(6,6)")
    page.keyboard.insert_text("middle ")
    expect(title).to_have_value("Alpha middle tomorrow tail")
    expect(mirror.locator("mark")).to_have_count(1)
    assert title.evaluate("el=>[el.selectionStart,el.selectionEnd]") == [13,13]
    title.evaluate("el=>el.setSelectionRange(6,12,'backward')")
    assert title.evaluate("el=>el.selectionDirection") == "backward"
    page.keyboard.insert_text("новое")
    expect(title).to_have_value("Alpha новое tomorrow tail")
    assert title.evaluate("el=>[el.selectionStart,el.selectionEnd]") == [11,11]
    title.press("Backspace")
    expect(title).to_have_value("Alpha ново tomorrow tail")
    assert title.evaluate("el=>[el.selectionStart,el.selectionEnd]") == [10,10]
    expect(mirror.locator("mark")).to_have_count(1)
    expect(title).to_be_focused()

    # Both layers must occupy the same content box. The browser, not the
    # decorative mirror, renders the editable text and the real selection.
    title.fill("Alpha tomorrow\nSecond line\nThird line\n")
    geometry = title.evaluate("""el => {
        const h=el.previousElementSibling, t=getComputedStyle(el), m=getComputedStyle(h);
        return {
            width:[el.clientWidth,h.clientWidth], height:[el.clientHeight,h.clientHeight],
            scrollHeight:[el.scrollHeight,h.scrollHeight],
            font:[t.fontSize,m.fontSize], line:[t.lineHeight,m.lineHeight],
            ink:t.color, fill:t.webkitTextFillColor, mirrorInk:m.color,
            markBackground:getComputedStyle(h.querySelector('mark')).backgroundColor
        };
    }""")
    assert abs(geometry["width"][0]-geometry["width"][1])<=1,geometry
    assert abs(geometry["height"][0]-geometry["height"][1])<=1,geometry
    assert abs(geometry["scrollHeight"][0]-geometry["scrollHeight"][1])<=2,geometry
    assert geometry["font"][0]==geometry["font"][1] and geometry["line"][0]==geometry["line"][1],geometry
    assert geometry["ink"]!=geometry["mirrorInk"] and geometry["fill"]!=geometry["mirrorInk"],geometry
    assert geometry["mirrorInk"]=="rgba(0, 0, 0, 0)",geometry
    assert geometry["markBackground"]!="rgba(0, 0, 0, 0)",geometry

    if not mobile:
        # ArrowDown in the middle must navigate the multiline title, not open
        # the description. At the end the existing description shortcut remains.
        title.evaluate("el=>el.setSelectionRange(2,2)")
        title.press("ArrowDown")
        expect(title).to_be_focused()
        assert title.evaluate("el=>el.selectionStart")>2
        expect(form.get_by_role("textbox",name="Description",exact=True)).to_have_count(0)

    # Composition events are synthetic here; they exercise the app's Enter
    # guard, not a physical OS IME or iOS keyboard.
    submits = title.evaluate("""el => {
        let submits=0;
        const count=event=>{event.preventDefault();event.stopImmediatePropagation();submits++;};
        const form=el.form;
        form.addEventListener('submit',count,true);
        el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));
        el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter'}));
        el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:''}));
        form.removeEventListener('submit',count,true);
        return submits;
    }""")
    assert submits==0,submits
    expect(form).to_be_visible()
    title.fill("")
    expect(mirror.locator("mark")).to_have_count(0)
    print("PASS native title selection, middle edits, multiline navigation and IME guard",flush=True)
