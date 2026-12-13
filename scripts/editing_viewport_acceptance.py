"""Simulate VisualViewport geometry only; desktop engines cannot show iOS UIKit."""
from contextlib import contextmanager
from playwright.sync_api import expect


@contextmanager
def viewport_geometry(page):
    # Override properties on this instance only; restore even on failure.
    page.evaluate("""() => {
      const viewport=window.visualViewport;
      const names=['height','offsetTop','scale'];
      const original=names.map(name=>[name,Object.getOwnPropertyDescriptor(viewport,name)]);
      window.__testEditingViewport={
        set(values) {
          for(const name of names)
            Object.defineProperty(viewport,name,{configurable:true,value:values[name]});
          viewport.dispatchEvent(new Event('resize'));
          viewport.dispatchEvent(new Event('scroll'));
        },
        restore() {
          for(const [name,descriptor] of original) {
            if(descriptor) Object.defineProperty(viewport,name,descriptor);
            else delete viewport[name];
          }
          viewport.dispatchEvent(new Event('resize'));
          viewport.dispatchEvent(new Event('scroll'));
        }
      };
    }""")
    try:
        yield lambda height,top=0,scale=1: page.evaluate(
            "values=>window.__testEditingViewport.set(values)",
            {"height":height,"offsetTop":top,"scale":scale},
        )
    finally:
        page.evaluate("""() => {
          window.__testEditingViewport.restore();
          delete window.__testEditingViewport;
        }""")


def verify_task_keyboard_geometry(page,form,field):
    before=field.input_value()
    field.focus()
    field.evaluate("node=>node.setSelectionRange(2,2)")
    with viewport_geometry(page) as viewport:
        viewport(390,24)
        expect(form).to_have_attribute("data-viewport-occluded","")
        expect(field).to_be_focused()
        expect(field).to_have_value(before)
        assert field.evaluate("node=>node.selectionStart===2&&node.selectionEnd===2")
        assert form.evaluate("""node=>{
          const rect=node.getBoundingClientRect();
          const footer=node.querySelector('.quick-add-footer').getBoundingClientRect();
          return rect.bottom<=415 && footer.bottom<=415 &&
            parseFloat(getComputedStyle(node).paddingBottom)===10;
        }""")
        viewport(390,24,1.5)
        expect(form).not_to_have_attribute("data-viewport-occluded","")
        expect(field).to_have_value(before)
        viewport(390,0)
        expect(form).to_have_attribute("data-viewport-occluded","")
    expect(form).not_to_have_attribute("data-viewport-occluded","")
    expect(field).to_have_value(before)
    assert form.evaluate("""node=>{
      const top=parseFloat(node.parentElement.style.getPropertyValue('--editing-viewport-top'));
      return Math.abs(top-Math.max(0,visualViewport.offsetTop))<=1;
    }""")
    print("PASS task keyboard occlusion geometry, zoom and draft caret",flush=True)


def verify_note_keyboard_geometry(page,notes,content):
    original=content.inner_text()
    expect(content).to_be_focused()
    with viewport_geometry(page) as viewport:
        viewport(390,24)
        expect(notes).to_have_attribute("data-viewport-occluded","true")
        page.wait_for_function("""()=>{
          const node=document.querySelector('[data-notes-workspace]');
          return node.getBoundingClientRect().bottom<=415 &&
            parseFloat(node.style.getPropertyValue('--notes-visible-height'))>0;
        }""")
        expect(content).to_be_focused()
        expect(content).to_have_text(original)
        expect(notes.get_by_role("toolbar",name="Markdown tools")).to_have_count(0)
        viewport(390,24,1.5)
        expect(notes).not_to_have_attribute("data-viewport-occluded","true")
        assert notes.evaluate("node=>!node.style.getPropertyValue('--notes-visible-height')")
        viewport(390,0)
        expect(notes).to_have_attribute("data-viewport-occluded","true")
    expect(notes).not_to_have_attribute("data-viewport-occluded","true")
    assert notes.evaluate("node=>!node.style.getPropertyValue('--notes-visible-height')")
    expect(content).to_have_text(original)
    print("PASS note keyboard occlusion geometry, zoom and restoration",flush=True)
