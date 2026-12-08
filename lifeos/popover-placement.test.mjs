import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placePopover } from './ui/features/task-editor/ui/popover-placement.mjs';

test('popover flips and clamps at each viewport corner', () => {
  for (const viewport of [
    {left:0,top:0,width:360,height:640},
    {left:0,top:0,width:1280,height:720},
    {left:120,top:160,width:280,height:300},
  ]) {
    const panel = {width:240,height:500};
    const right = viewport.left+viewport.width;
    const bottom = viewport.top+viewport.height;
    for (const x of [viewport.left-40,right-32]) {
      for (const y of [viewport.top+8,bottom-40]) {
        const anchor={left:x,top:y,bottom:y+32};
        const box=placePopover(anchor,panel,viewport);
        assert.ok(box.left >= viewport.left+8);
        assert.ok(box.left+panel.width <= right-8);
        assert.ok(box.top >= viewport.top+8);
        assert.ok(box.top+Math.min(panel.height,box.maxHeight) <= bottom-8);
        assert.ok(box.maxHeight>0);
        if(y===viewport.top+8) assert.ok(box.top>=anchor.bottom);
        else assert.ok(box.top+Math.min(panel.height,box.maxHeight)<=anchor.top);
      }
    }
  }
});

test('popover adapts to a reduced visual viewport without moving outside it', () => {
  const panel={width:200,height:300};
  const anchor={left:300,top:230,bottom:260};
  const viewport={left:90,top:180,width:240,height:200};
  const box=placePopover(anchor,panel,viewport);
  assert.ok(box.left>=98 && box.left+panel.width<=322);
  assert.ok(box.top>=188 && box.top+Math.min(panel.height,box.maxHeight)<=372);
  assert.ok(box.maxHeight<panel.height);
});
