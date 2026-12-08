import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parentChainSql, parentChainGuard } from './domain/task-parent.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE lifeos_records (id TEXT PRIMARY KEY, kind TEXT, data_json TEXT, revision INTEGER)');
  const put = (id, parent = null, kind = 'Task') => db.prepare('INSERT INTO lifeos_records VALUES (?,?,?,1)').run(id,kind,JSON.stringify({parent_id:parent}));
  const safe = (parent,id) => Boolean(db.prepare(parentChainSql).get(parent,id));
  const update = (id,parent,guard=parent) => db.prepare('UPDATE lifeos_records SET data_json=?,revision=revision+1 WHERE id=?'+parentChainGuard).run(JSON.stringify({parent_id:parent}),id,guard,guard,id).changes;
  const get = id=>JSON.parse(db.prepare('SELECT data_json FROM lifeos_records WHERE id=?').get(id).data_json).parent_id;
  return {db,put,safe,update,get};
}

test('valid nested ancestry and reparenting to a separate tree',()=>{
  const f=fixture();f.put('a');f.put('b','a');f.put('c','b');f.put('x');
  assert.equal(f.safe('c','new'),true);
  assert.equal(f.update('c','x'),1);
  assert.equal(f.get('c'),'x');
});
test('self and indirect cycles are rejected without changing membership',()=>{
  const f=fixture();f.put('a');f.put('b','a');f.put('c','b');
  for(const parent of ['a','b','c']) {
    assert.equal(f.safe(parent,'a'),false);
    assert.equal(f.update('a',parent),0);
  }
  assert.equal(f.get('a'),null);
});
test('existing cycles, broken chains and wrong-kind ancestors terminate and reject new attachments',()=>{
  const f=fixture();f.put('a','b');f.put('b','a');f.put('c','missing');f.put('project',null,'Project');f.put('d','project');f.put('x');
  for(const parent of ['a','b','c','d','missing','project']) assert.equal(f.safe(parent,'x'),false,parent);
  assert.equal(f.update('a',null,null),1);
  assert.equal(f.safe('b','x'),true);
});
test('write-time guard rejects a cycle created after prevalidation',()=>{
  const f=fixture();f.put('a');f.put('b');
  assert.equal(f.safe('b','a'),true);
  assert.equal(f.update('b','a'),1);
  assert.equal(f.update('a','b'),0);
  assert.equal(f.get('a'),null);
  assert.equal(f.get('b'),'a');
});
test('unchanged legacy parent reference can be retained; detach is allowed',()=>{
  const f=fixture();f.put('a','b');f.put('b','a');
  assert.equal(f.update('a','b',null),1);
  assert.equal(f.update('a',null,null),1);
  assert.equal(f.get('a'),null);
});
