import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeClock } from './ui/entities/task/intent/calendar.mjs';
import { resolveTemporalDraft } from './ui/features/task-editor/model/temporal-draft.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/development/smart-quick-add-cases.json', import.meta.url), 'utf8'));
const reference = fixture.reference;
const project = { id: 'fixture-project', title: 'Work' };
const section = { id: 'fixture-section', title: 'Next', data: { scope_type: 'project', scope_id: project.id } };

for (const item of fixture.cases.filter(({ phase }) => phase === 'C4')) {
  test(item.id + ': ' + item.input, () => {
    const projects = item.id === 'SQA-117' ? [project, { ...project, id: 'duplicate' }] : [project];
    const actual = resolveTemporalDraft({
      title: item.input, reference, legacyLabels: true,
      scopeOptions: { projects, sections: [section] },
    });
    const clock = makeClock(reference);
    const local = actual.scheduledAt ? clock.local(new Date(actual.scheduledAt)) : null;
    const observed = {
      title: actual.title,
      priority: actual.priority,
      status: actual.status,
      labels: actual.labels ? actual.labels.split(', ') : [],
      project_id: actual.projectId,
      section_id: actual.sectionId,
      estimate_minutes: actual.estimateMinutes,
      schedule: local && { day: local.day, time: actual.hasTime ? local.time : null },
      consumedSpans: actual.applied.map(({ start, end }) => ({ start, end })),
    };
    for (const [key, expected] of Object.entries(item.expected)) {
      if (key === 'diagnostic') assert.ok(actual.diagnostics.some(({ code }) => code === expected), JSON.stringify(actual));
      else assert.deepEqual(observed[key], expected, key);
    }
    for (const span of actual.applied) assert.equal(item.input.slice(span.start, span.end), span.text);
  });
}

test('section shortcuts never consume only the beginning of a path', () => {
  const scopeOptions = {
    sections: [{ id: 'usr', title: 'usr' }, { id: 'file', title: 'file' }],
  };
  for (const title of ['Read /usr/bin', 'Open /file.txt', 'Read /usr/Friday', 'Open https://example.com/usr']) {
    const result = resolveTemporalDraft({ title, reference, scopeOptions });
    assert.equal(result.title, title);
    assert.equal(result.sectionId, '');
    assert.equal(result.scheduledAt, '');
    assert.deepEqual(result.applied, []);
  }
});

test('section cannot resolve against old destination when explicit project is unresolved', () => {
  const title = 'Review #project:Missing /Next';
  const scopeOptions = {
    projects: [project], sections: [section], scope: { project_id: project.id },
  };
  const result = resolveTemporalDraft({ title, reference, scopeOptions });
  assert.equal(result.title, title);
  assert.equal(result.projectId, project.id);
  assert.equal(result.sectionId, '');
  assert.deepEqual(result.applied, []);
  const rejectedSpans = result.candidates.filter(c => c.kind === 'project');
  const chosen = resolveTemporalDraft({ title, reference, scopeOptions, rejectedSpans });
  assert.equal(chosen.title, 'Review #project:Missing');
  assert.equal(chosen.sectionId, section.id);
});

test('bare hash retains historic semantics and escaped title tokens remain literal', () => {
  for (const legacyLabels of [true,false]) {
    const result = resolveTemporalDraft({ title:'Review #Work', reference, legacyLabels, scopeOptions:{projects:[project]} });
    assert.equal(result.projectId,'');
    assert.equal(result.title, legacyLabels ? 'Review' : 'Review #Work');
    assert.equal(result.labels, legacyLabels ? 'Work' : '');
  }
  const title = 'Review \\#Work \\p1';
  const escaped = resolveTemporalDraft({ title, reference, legacyLabels:true });
  assert.equal(escaped.title,title);
  assert.deepEqual(escaped.applied,[]);
});
