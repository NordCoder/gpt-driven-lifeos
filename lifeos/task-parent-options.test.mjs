import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parentOptions, changedParentFields } from './ui/features/task-editor/model/parent-options.mjs';

const task = (id, data = {}, extra = {}) => ({id,kind:'Task',title:id,project_id:'p',area_id:'a',data:{subject_id:'s',...data},...extra});
const scope={project_id:'p',area_id:'a',subject_id:'s'};

test('eligible parents exclude self, descendants, cyclic chains, closed records and foreign scope',()=>{
 const rows=[task('root'),task('self',{parent_id:'root'}),task('child',{parent_id:'self'}),task('grandchild',{parent_id:'child'}),task('cycle1',{parent_id:'cycle2'}),task('cycle2',{parent_id:'cycle1'}),task('archived',{}, {archived_at:'now'}),task('done',{status:'done'}),task('cancelled',{status:'cancelled'}),task('otherProject',{}, {project_id:'other'}),task('otherArea',{}, {area_id:'other'}),task('otherSubject',{subject_id:'other'}),task('valid')];
 assert.deepEqual(parentOptions(rows,'self',scope).map(row=>row.id),['root','valid']);
});
test('search uses known ancestors and newer revisions without treating a partial read as a complete tree',()=>{
 const found=[task('descendant',{parent_id:'child'}),task('unknown',{parent_id:'missing'}),task('candidate',{}, {revision:1})];
 const known=[task('child',{parent_id:'self'}),task('candidate',{parent_id:'self'}, {revision:2})];
 assert.deepEqual(parentOptions(found,'self',scope,known).map(row=>row.id),['unknown']);
});
test('unchanged links preserve rank; changed parent or promotion resets rank',()=>{
 assert.deepEqual(changedParentFields({parent_id:'p',position:42},'p'),{});
 assert.deepEqual(changedParentFields({parent_id:'p',position:42},''),{parent_id:null,position:null});
 assert.deepEqual(changedParentFields({position:42},'p'),{parent_id:'p',position:null});
 assert.deepEqual(changedParentFields({},''),{});
});

test('shared ancestor paths are checked once even for a deep tree or imported cycle', () => {
  for (const rootParent of [null, 'self', '250']) {
    let reads = 0;
    const rows = Array.from({ length: 500 }, (_, i) => {
      const row = task(String(i));
      Object.defineProperty(row.data, 'parent_id', {
        get() {
          reads++;
          return i ? String(i - 1) : rootParent;
        },
      });
      return row;
    });
    const options = parentOptions(rows, 'self', scope);
    assert.equal(options.length, rootParent === null ? rows.length : 0);
    assert.ok(reads <= rows.length, 'each parent link is followed at most once per snapshot');
  }
});

test('a repeated page item cannot duplicate a choice or override a newer ineligible record', () => {
  const valid = task('valid', {}, { revision: 1 });
  const closed = task('closed', {}, { revision: 1 });
  const known = [task('closed', { status: 'done' }, { revision: 2 })];
  const options = parentOptions([valid, closed, valid, closed], 'self', scope, known);
  assert.deepEqual(options, [valid]);
});
