import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateData } from './schema.mjs';
import { resolveAreaView, isSubjectCollection } from './ui/pages/areas/area-model.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';
import { subjectSummary } from './ui/pages/study/subject-summary.mjs';

const area = { id: 'los_' + 'a'.repeat(32), kind: 'Area', title: 'New name', data: {} };
const collection = {
  id: 'los_' + 'b'.repeat(32), kind: 'Collection', area_id: area.id, title: 'Renamed subjects',
  data: { fields: [{ key: 'points', type: 'number' }, { key: 'maximum', type: 'number' }, { key: 'state', type: 'status' }] },
};
const page = { id: 'los_' + 'c'.repeat(32), kind: 'WorkspacePage', title: 'Area dashboard', data: {
  layout: [{ key: 'note', type: 'text', title: 'Focus', text: 'Keep going' }],
}};
const result = (items, partial = false) => ({items, partial});

test('area configuration is additive and uses checked reference kinds', () => {
  const checked = validateData('Area', { area_view: 'study', subject_collection_id: collection.id, workspace_page_id: page.id });
  assert.deepEqual(checked.refs.map(({kind}) => kind), ['Collection', 'WorkspacePage']);
  assert.deepEqual(validateData('Area', {}).refs, []);
  assert.throws(() => validateData('Area', {area_view:'unknown'}));
});

test('legacy subjects and finance discovery do not depend on the area title', () => {
  assert.equal(resolveAreaView(area, result([collection])).mode, 'study');
  assert.equal(resolveAreaView({...area, title: 'Study'}, result([])).mode, 'tasks');
  assert.equal(resolveAreaView(area, result([]), {Expense:[{}]}).mode, 'finance');
  assert.equal(resolveAreaView({...area, data:{area_view:'tasks'}}, result([collection])).mode, 'tasks');
  assert.equal(isSubjectCollection({...collection, area_id: 'another'}, area), false);
  assert.equal(resolveAreaView(area, result([collection], true)).issue, 'SUBJECT_COLLECTION_PARTIAL');
});

test('explicit subject reference and linked page survive rename and truncated discovery', async () => {
  const selected = {...area, data:{area_view:'study', subject_collection_id:collection.id, workspace_page_id:page.id}};
  const renamed = {...collection, title:'Other name', data:{fields:[]}};
  const snapshot = await queryView('area:' + area.id, {
    request: async (_operation, {id}) => ({record: id === area.id ? selected : id === page.id ? page : renamed}),
    list: async ({kind}) => result(kind === 'CollectionRecord' ? [{id:'subject'}] : [], kind === 'Collection'),
  });
  assert.equal(snapshot.collection.id, collection.id);
  assert.equal(snapshot.areaMode, 'study');
  assert.equal(snapshot.dashboard.blocks[0].block.text, 'Keep going');
  assert.equal(snapshot.partial.Collection, true);
});

test('a missing linked workspace does not prevent native tasks from rendering', async () => {
  const snapshot = await queryView('area:' + area.id, {
    request: async (_operation, {id}) => {
      if (id !== area.id) throw Error('missing');
      return {record:{...area,data:{area_view:'tasks', workspace_page_id:page.id}}};
    },
    list: async ({kind}) => result(kind === 'Task' ? [{id:'t',area_id:area.id}] : []),
  });
  assert.equal(snapshot.dashboard, null);
  assert.ok(snapshot.areaDashboardError);
  assert.equal(snapshot.records.Task.length, 1);
});

test('embedded block creation preserves source scope, and subject scores never fabricate missing values', () => {
  assert.equal(resolveEditorContext({kind:'Task', defaults:{area_id:'other',preserveScope:true}, active:'area:' + area.id, selectedArea:area}).defaults.area_id,'other');
  assert.equal(subjectSummary({data:{points:0,maximum:100}}).scores.progress, 0);
  assert.equal(subjectSummary({data:{points:80,maximum:0,material:'javascript:alert(1)'}}).scores, null);
  assert.equal(subjectSummary({data:{material:'javascript:alert(1)'}}).resource, null);
});
