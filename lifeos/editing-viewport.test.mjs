import test from 'node:test';
import assert from 'node:assert/strict';
import {
  editingViewport,
  editingViewportSnapshot,
  visibleEditingHeight,
} from './ui/shared/ui/editing-viewport.mjs';

const base = { layoutHeight: 844, height: 844, offsetTop: 0, scale: 1 };

test('normal viewport and browser chrome are not keyboard occlusion', () => {
  assert.deepEqual(editingViewport(base), { top:0,height:844,bottom:844,occluded:false });
  assert.equal(editingViewport({...base,height:790}).occluded,false);
  assert.equal(visibleEditingHeight(editingViewport(base),0),null);
});

test('keyboard and input accessory are represented by measured occlusion', () => {
  const view=editingViewport({...base,height:392,offsetTop:28});
  assert.deepEqual(view,{top:28,height:392,bottom:420,occluded:true});
  assert.equal(visibleEditingHeight(view,16),404);
  assert.equal(visibleEditingHeight(view,450),0);
});

test('panned and transient overscroll viewports are bounded by the layout viewport', () => {
  assert.deepEqual(editingViewport({...base,height:400,offsetTop:500}),{
    top:500,height:344,bottom:844,occluded:true,
  });
  assert.equal(editingViewport({...base,height:400,offsetTop:-20}).top,0);
  assert.equal(editingViewport({...base,offsetTop:900}),null);
});

test('zoom, invalid geometry and rotation cannot create a stale keyboard state', () => {
  assert.equal(editingViewport({...base,height:400,scale:1.5}),null);
  assert.equal(editingViewport({...base,height:NaN}),null);
  assert.equal(editingViewport({...base,height:0}),null);
  assert.equal(editingViewport({...base,layoutHeight:0}),null);
  assert.equal(editingViewport({...base,layoutHeight:390,height:390}).occluded,false);
  const view=editingViewportSnapshot({height:390,offsetTop:10,scale:1},844);
  assert.equal(view.bottom,400);
  assert.equal(visibleEditingHeight(view,NaN),null);
});
