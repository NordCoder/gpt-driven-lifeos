import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBlock, parseDraft, reorderBlocks, validateDraft, historyLayouts, fieldOptions } from './ui/features/dynamic-workspace/builder-model.mjs';
import { COMPONENTS } from './ui/config.mjs';
import { KINDS } from './schema.mjs';

test('all block types generate a valid declarative draft and reorder without losing metadata', () => {
  const layout = [];
  for (const type of COMPONENTS) layout.push(makeBlock(type, layout));
  assert.ok(validateDraft(JSON.stringify(layout), KINDS).layout);
  const moved = reorderBlocks(layout, layout[0].key, layout[2].key);
  assert.equal(moved[2], layout[0]);
  assert.equal(layout[0].type, 'table');
  assert.equal(reorderBlocks(layout, 'missing', layout[0].key), layout);
});

test('invalid JSON, duplicate keys, unsafe sources and oversized drafts fail validation', () => {
  assert.equal(parseDraft('{'), null);
  const block = makeBlock('list', []);
  assert.equal(parseDraft(JSON.stringify([block, block])), null);
  assert.ok(validateDraft(JSON.stringify([{ ...block, source: { kind: 'WorkspacePage' } }]), KINDS).error);
  const large = Array.from({length: 5}, (_, i) => ({...makeBlock('text', []), key: 'text_' + i, text: 'a'.repeat(4000)}));
  assert.match(validateDraft(JSON.stringify(large), KINDS).error, /16 KiB/);
});

test('history only restores valid layouts for the requested page, and field choices include custom fields', () => {
  const layout = [makeBlock('text', [])];
  const entry = { revision: 1, after: { id: 'p', kind: 'WorkspacePage', data: { layout } } };
  assert.equal(historyLayouts([entry], 'p', KINDS)[0].layout[0].key, layout[0].key);
  assert.deepEqual(historyLayouts([entry], 'q', KINDS), []);
  const fields = fieldOptions({ source: { kind: 'CollectionRecord', collection_id: 'c' }, formulas: [{key:'ratio',label:'Ratio'}] }, {}, { Collection: [{id:'c',data:{fields:[{key:'score',label:'Score'}]}}] });
  assert.ok(fields.some((field) => field.value === 'data.score'));
  assert.ok(fields.some((field) => field.value === 'calc.ratio'));
});
