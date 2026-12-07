import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inlineCreateRequest } from './ui/features/task-editor/model/inline-create.mjs';

test('inline add preserves explicit scope and uses a literal title', () => {
  const request = inlineCreateRequest('  Read tomorrow #docs  ', {
    area_id: 'a', project_id: 'p',
    data: { section_id: 's', scheduled_at: '2026-12-08T12:00:00Z' },
  }, 'stable_key');
  assert.deepEqual(request, {
    kind: 'Task', title: 'Read tomorrow #docs', mutation_key: 'stable_key',
    area_id: 'a', project_id: 'p',
    data: { status: 'todo', section_id: 's', scheduled_at: '2026-12-08T12:00:00Z' },
  });
  assert.equal(inlineCreateRequest('   ', {}, 'stable_key'), null);
});
