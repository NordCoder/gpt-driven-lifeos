import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteDraftRegistry } from './ui/features/notes/note-draft-registry.mjs';

const id = 'los_' + 'a'.repeat(32);
const record = (revision, body) => ({
  id, kind: 'JournalEntry', title: 'Private note', revision, data: { body },
});

function setup() {
  const events = new Map(), writes = [], receipts = [];
  let sequence = 0;
  const registry = createNoteDraftRegistry({
    eventTarget: {
      addEventListener(name, fn) { events.set(name, fn); },
      removeEventListener(name, fn) {
        assert.equal(events.get(name), fn);
        events.delete(name);
      },
    },
    key: () => 'draft_' + ++sequence,
    schedule: () => 1,
    cancel: () => {},
    onConfirmed: item => receipts.push(item),
    request: (operation, args) => new Promise((resolve, reject) => {
      writes.push({operation,args,resolve,reject});
    }),
  });
  return {registry, events, writes, receipts};
}

test('navigation flushes drafts and retains exact unknown requests across remounts', async () => {
  const {registry:r,events,writes,receipts} = setup();
  const original = record(1,'original');
  const c = r.open(original);
  c.edit('first');
  assert.equal(events.has('beforeunload'),true);
  assert.equal(r.isDirty(id),true);
  r.close(id);
  assert.equal(writes.length,1);
  assert.equal(r.getSnapshot()[0].controller,c);
  writes[0].reject({code:'NETWORK_UNKNOWN'});
  await Promise.resolve();
  assert.equal(c.getSnapshot().phase,'unknown');
  assert.equal(r.discard(id),false);
  assert.equal(r.open(original),c);
  assert.deepEqual(r.getSnapshot(),[]);
  c.edit('second');
  const retry=c.save();
  assert.equal(writes[1].args,writes[0].args);
  writes[1].resolve({record:record(2,'first')});
  await retry;
  assert.equal(c.getSnapshot().phase,'dirty');
  r.close(id);
  assert.equal(writes[2].args.expected_revision,2);
  assert.equal(writes[2].args.data.body,'second');
  writes[2].resolve({record:record(3,'second')});
  await Promise.resolve();
  assert.deepEqual(r.getSnapshot(),[]);
  assert.equal(events.has('beforeunload'),false);
  assert.equal(receipts.length,2);
  assert.notEqual(r.open(record(3,'second')),c);
  r.dispose();
});

test('detached conflicted drafts survive navigation until explicitly discarded', () => {
  const {registry:r,events,writes} = setup();
  const c=r.open(record(1,'original'));
  c.edit('local draft');
  c.observe(record(2,'remote'));
  r.close(id);
  assert.equal(r.getSnapshot()[0].controller.getSnapshot().body,'local draft');
  assert.equal(writes.length,0);
  assert.equal(r.discard(id),true);
  assert.deepEqual(r.getSnapshot(),[]);
  assert.equal(events.has('beforeunload'),false);
  r.dispose();
});
