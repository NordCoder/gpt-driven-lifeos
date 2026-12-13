import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTasksBySection, buildTaskTree } from './ui/entities/task/tree.mjs';
import { planTreeDrop, planTaskOrder, projectTaskOrder, canOrderSection } from './ui/features/task-sections/order-model.mjs';

const section={id:'s',title:'Section',data:{}};
const row=(id,data={})=>({id,revision:1,kind:'Task',data});
test('move root into a ranked section with one write and preserve its subtree',()=>{
 const a=row('a',{due_date:'2027-01-01'}), b=row('b',{section_id:'s',position:100}), c=row('c',{section_id:'s',position:200}), child=row('child',{parent_id:'a'});
 const rows=[a,b,c,child];
 const plan=planTaskOrder(groupTasksBySection(rows,[section]),'a','s','c');
 assert.equal(plan.length,1);
 assert.deepEqual(plan[0].data,{section_id:'s',section:null,position:150});
 const projected=projectTaskOrder(rows,new Map(plan.map(({record,data})=>[record.id,{revision:record.revision,data}])));
 const grouped=groupTasksBySection(projected,[section]);
 assert.deepEqual(buildTaskTree(grouped.get('s').rows).roots.map(r=>r.id),['b','a','c']);
 assert.equal(projected.find(r=>r.id==='child'),child);
 assert.equal(projected[0].data.due_date,a.data.due_date);
 assert.equal(rows[0],a);
});
test('rebalance equal or missing ranks and reject unsupported legacy/orphan moves',()=>{
 const a=row('a',{section_id:'s'}), b=row('b',{section_id:'s'}), c=row('c',{section_id:'s'}), orphan=row('orphan',{parent_id:'missing'}), legacy=row('legacy',{section:'Old'});
 const rows=[a,b,c,orphan,legacy];
 const groups=groupTasksBySection(rows,[section]);
 const plan=planTaskOrder(groups,'c','s','a');
 assert.deepEqual(plan.map(({record,data})=>[record.id,data.position]),[['c',1024],['a',2048],['b',3072]]);
 assert.equal(planTaskOrder(groups,'a','s','b').length,0);
 assert.equal(planTaskOrder(groups,'orphan','s'),null);
 assert.equal(planTaskOrder(groups,'legacy','s'),null);
 assert.equal(planTaskOrder(groups,'a','unsectioned'),null);
});

test('cyclic groups cannot be ranked as empty destinations',()=>{
 const a=row('a',{parent_id:'b',section_id:'s'}),b=row('b',{parent_id:'a',section_id:'s'}),x=row('x');
 const groups=groupTasksBySection([a,b,x],[section]);
 assert.equal(canOrderSection(groups.get('s')),false);
 assert.equal(planTaskOrder(groups,'x','s'),null);
});

test('tree drops nest, reorder, promote and reject cycles and unrelated scopes',()=>{
 const rows=[row('a'),row('b'),row('c',{parent_id:'a'}),row('d',{parent_id:'a'}),{...row('foreign'),area_id:'other'}];
 const groups=groupTasksBySection(rows,[]);
 const drop=(id,target)=>planTreeDrop(groups,id,{section:'unsectioned',...target});
 assert.equal(drop('a',{inside:'c'}),null);
 assert.equal(drop('b',{inside:'foreign'}),null);
 assert.equal(drop('b',{before:'c'})[0].data.parent_id,'a');
 assert.equal(drop('c',{inside:'b'})[0].data.parent_id,'b');
 assert.equal(drop('c',{before:'a'})[0].data.parent_id,null);
 const [move]=drop('d',{before:'c'});
 assert.equal(move.data.parent_id,'a');
 assert.equal(move.siblingsChanged.length,1);
 assert.ok(move.data.position<move.siblingsChanged[0].data.position);
 assert.deepEqual(drop('c',{before:'d'}),[]);
});
