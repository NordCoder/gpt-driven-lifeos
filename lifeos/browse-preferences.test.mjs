import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readBrowseGroup,
  readBrowseGroups,
  writeBrowseGroup,
} from './ui/pages/browse/browse-preferences.mjs';
import { clampScroll } from './ui/app/layout/useWorkspaceScroll.mjs';

function memoryStorage(initial = null) {
  let value = initial;
  return { getItem: () => value, setItem: (_, next) => (value = next) };
}

test('Browse preferences retain independent groups and reject unexpected fields', () => {
  const storage = memoryStorage('{"areas":false,"more":true,"goals":"false","unknown":false}');
  assert.deepEqual(readBrowseGroups(storage), { areas: false, more: true });
  assert.equal(readBrowseGroup('areas', storage), false);
  assert.equal(readBrowseGroup('goals', storage), true);
  writeBrowseGroup('projects', false, storage);
  writeBrowseGroup('areas', true, storage);
  writeBrowseGroup('unknown', false, storage);
  writeBrowseGroup('goals', 'false', storage);
  assert.deepEqual(readBrowseGroups(storage), { areas: true, projects: false, more: true });
});

test('missing, corrupt and blocked storage leave Browse usable', () => {
  for (const storage of [memoryStorage(), memoryStorage('{'), memoryStorage('null')]) {
    assert.equal(readBrowseGroup('areas', storage), true);
  }
  const blocked = {
    getItem: () => { throw Error('blocked'); },
    setItem: () => { throw Error('blocked'); },
  };
  assert.deepEqual(readBrowseGroups(blocked), {});
  assert.doesNotThrow(() => writeBrowseGroup('areas', false, blocked));
});

test('saved tab scroll is bounded by the current document geometry', () => {
  assert.equal(clampScroll(480, 2000, 800), 480);
  assert.equal(clampScroll(480, 1000, 800), 200);
  assert.equal(clampScroll(480, 500, 800), 0);
  assert.equal(clampScroll(-1, 2000, 800), 0);
  assert.equal(clampScroll(Infinity, 2000, 800), 0);
});
