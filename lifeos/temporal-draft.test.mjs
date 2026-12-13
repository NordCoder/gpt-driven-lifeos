import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  intentReference,
  parseTemporalField,
  remapRejectedSpans,
  resolveTemporalDraft,
  temporalFieldOverrides,
} from './ui/features/task-editor/model/temporal-draft.mjs';

const reference = intentReference(new Date('2026-12-09T10:00:00Z'), 'Europe/Tallinn');
const draft = (title, overrides = {}) => resolveTemporalDraft({ title, reference, ...overrides });

test('smart draft maps planned day/time and independent deadline to API-ready fields', () => {
  const result = draft('Позвонить в пятницу в 16:30 {18 декабря}');
  assert.equal(result.title, 'Позвонить');
  assert.equal(result.scheduledAt, '2026-12-11T14:30:00.000Z');
  assert.equal(result.hasTime, true);
  assert.equal(result.dueDate, '2026-12-18');
  assert.equal(result.applied.length, 2);
});

test('date-only input uses local noon and never creates a deadline', () => {
  const result = draft('Call tomorrow');
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
  assert.equal(result.hasTime, false);
  assert.equal(result.dueDate, '');
});

test('existing title edits remain literal, retaining exact date fields', () => {
  const initial = { scheduled_at: '2027-01-03T08:12:34.567Z', scheduled_has_time: true, due_date: '2027-01-07', repeat: 'weekly' };
  const result = draft('Call tomorrow every day', { enabled: false, initial });
  assert.equal(result.title, 'Call tomorrow every day');
  assert.equal(result.scheduledAt, initial.scheduled_at);
  assert.equal(result.dueDate, initial.due_date);
  assert.equal(result.repeat, initial.repeat);
  assert.deepEqual(result.candidates, []);
});

test('explicit clear and manual schedule win without swallowing title words', () => {
  const initial = { scheduled_at: '2026-12-09T10:00:00Z', scheduled_has_time: false, due_date: '2026-12-20' };
  const result = draft('Call tomorrow', { initial, manualSchedule: { at: '', hasTime: false } });
  assert.equal(result.title, 'Call tomorrow');
  assert.equal(result.scheduledAt, '');
  assert.equal(result.dueDate, initial.due_date);
  assert.equal(result.diagnostics[0].code, 'manual_conflict');
  const cleared = draft('Call no date', { initial });
  assert.equal(cleared.title, 'Call');
  assert.equal(cleared.scheduledAt, '');
  assert.equal(cleared.dueDate, initial.due_date);
});

test('date override and deletion of recognized phrase restore inherited schedule', () => {
  const initial = { scheduled_at: '2026-12-09T10:00:00Z', scheduled_has_time: false };
  assert.equal(draft('Call Friday', { initial }).scheduledAt, '2026-12-11T10:00:00.000Z');
  assert.equal(draft('Call', { initial }).scheduledAt, initial.scheduled_at);
});

test('manual deadline preserves conflicting phrase while accepting separate schedule', () => {
  const result = draft('Call tomorrow {18 декабря}', { manualDueDate: '2026-12-20' });
  assert.equal(result.title, 'Call {18 декабря}');
  assert.equal(result.dueDate, '2026-12-20');
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
});

test('rejected recognition survives surrounding edits but not changes to the phrase', () => {
  const input = 'Call tomorrow';
  const span = draft(input).candidates[0];
  const next = 'Please ' + input;
  const rejectedSpans = remapRejectedSpans(input, next, [span]);
  assert.equal(rejectedSpans[0].start, span.start + 7);
  const result = draft(next, { rejectedSpans });
  assert.equal(result.title, next);
  assert.equal(result.scheduledAt, '');
  assert.deepEqual(remapRejectedSpans(next, 'Please Call Friday', rejectedSpans), []);
});

test('new title rules are structured and unsupported compound clauses stay literal', () => {
  const daily = draft('Почта каждый день');
  assert.equal(daily.title, 'Почта');
  assert.equal(daily.repeat, '');
  assert.equal(daily.recurrence.unit, 'day');
  assert.equal(daily.scheduledAt, '2026-12-09T10:00:00.000Z');
  const compound = draft('Почта каждый понедельник и четверг');
  assert.equal(compound.title, 'Почта');
  assert.deepEqual(compound.recurrence.weekdays, [1, 4]);
  const raw = 'Почта каждый понедельник каждый час';
  const invalid = draft(raw);
  assert.equal(invalid.title, raw);
  assert.equal(invalid.recurrence, null);
  assert.equal(invalid.scheduledAt, '');
  assert.equal(invalid.diagnostics[0].code, 'unsupported');
});

test('manually replaced recurrence does not delete the conflicting old phrase', () => {
  const result = draft('Почта каждый день', { manualRepeat: 'weekly' });
  assert.equal(result.title, 'Почта каждый день');
  assert.equal(result.recurrence.unit, 'week');
  assert.equal(result.repeat, '');
});

test('empty cleaned title is not submittable and can be kept as literal', () => {
  const result = draft('завтра');
  assert.equal(result.submitAllowed, false);
  const literal = draft('завтра', { rejectedSpans: result.candidates });
  assert.equal(literal.title, 'завтра');
  assert.equal(literal.submitAllowed, true);
});

test('date-only and timed DST edge cases do not delete unusable expressions', () => {
  const result = draft('Call 2027-03-28 03:30', {
    reference: intentReference(new Date('2027-03-27T10:00:00Z'), 'Europe/Tallinn'),
  });
  assert.equal(result.title, 'Call 2027-03-28 03:30');
  assert.equal(result.scheduledAt, '');
  assert.equal(result.diagnostics[0].code, 'nonexistent_wall_time');
  const skippedDay = draft('Call 2011-12-30', {
    reference: intentReference(new Date('2011-12-29T10:00:00Z'), 'Pacific/Apia'),
  });
  assert.equal(skippedDay.title, 'Call 2011-12-30');
  assert.equal(skippedDay.scheduledAt, '');
  assert.equal(skippedDay.diagnostics[0].code, 'nonexistent_wall_time');
});

test('legacy hash labels remain compatible but protected literal text is not consumed', () => {
  const result = draft('Review "#Friday" https://example.com/#keep #work tomorrow', { legacyLabels: true });
  assert.equal(result.title, 'Review "#Friday" https://example.com/#keep');
  assert.deepEqual(result.titleLabels, ['work']);
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
  assert.equal(draft('#work tomorrow', { legacyLabels: true }).submitAllowed, false);
  assert.equal(draft('Review #work', { legacyLabels: false }).title, 'Review #work');
});

test('natural field input requires a complete valid date and keeps the fields distinct', () => {
  assert.deepEqual(parseTemporalField('пятница в 19', 'schedule', reference), {
    schedule: { at: '2026-12-11T17:00:00.000Z', hasTime: true },
  });
  assert.deepEqual(parseTemporalField('пятница', 'deadline', reference), { dueDate: '2026-12-11' });
  assert.deepEqual(parseTemporalField('no date', 'schedule', reference), { schedule: { at: '', hasTime: false } });
  assert.deepEqual(parseTemporalField('no date', 'deadline', reference), { dueDate: '' });
  for (const [phrase, kind] of [['Call tomorrow', 'schedule'], ['tomorrow 19:00', 'deadline'], ['Friday and Monday', 'schedule'], ['{2026-12-20}', 'schedule']])
    assert.ok(parseTemporalField(phrase, kind, reference).error, phrase);
});

test('recurrence and independent deadline have distinct rejectable spans', () => {
  const title = 'Почта каждый пн и пт в 19:00 {31 декабря}';
  const result = draft(title);
  assert.equal(result.title, 'Почта');
  assert.equal(result.applied.length, 2);
  assert.equal(result.dueDate, '2026-12-31');
  assert.equal(result.scheduledAt, '2026-12-11T17:00:00.000Z');
  assert.equal(result.hasTime, true);
  const rejected = draft(title, { rejectedSpans: result.candidates.filter(c => c.kind === 'recurrence') });
  assert.equal(rejected.title, 'Почта каждый пн и пт в 19:00');
  assert.equal(rejected.recurrence, null);
  assert.equal(rejected.dueDate, '2026-12-31');
  assert.equal(rejected.scheduledAt, '');
});

test('manual scheduled move preserves rule, clear rejects inferred rule without swallowing text', () => {
  const title = 'Call every 3 days';
  const moved = draft(title, { manualSchedule: { at: '2026-12-13T10:00:00Z', hasTime: false } });
  assert.equal(moved.recurrence.interval, 3);
  assert.equal(moved.recurrence.anchor, '2026-12-09');
  assert.equal(moved.scheduledAt, '2026-12-13T10:00:00Z');
  const cleared = draft(title, { manualSchedule: { at: '', hasTime: false } });
  assert.equal(cleared.title, title);
  assert.equal(cleared.recurrence, null);
  assert.equal(cleared.scheduledAt, '');
});

test('structured existing rule keeps exact anchor and schedule across unrelated edits', () => {
  const original = draft('Call every 3 days');
  const initial = { recurrence: original.recurrence, scheduled_at: original.scheduledAt, scheduled_has_time: false };
  const existing = draft('Call tomorrow', { initial, enabled: false });
  assert.equal(existing.title, 'Call tomorrow');
  assert.deepEqual(existing.recurrence, initial.recurrence);
  assert.equal(existing.scheduledAt, initial.scheduled_at);
  const invalidClear = draft('Call', { initial, enabled: false, manualSchedule: { at: '', hasTime: false } });
  assert.ok(invalidClear.repeatError);
  const removed = draft('Call', { initial, enabled: false, manualRepeat: '' });
  assert.equal(removed.recurrence, null);
  assert.equal(removed.scheduledAt, initial.scheduled_at);
  const changed = draft('Call', { initial, enabled: false, manualRepeat: 'every 2 weeks' });
  assert.equal(changed.recurrence.interval, 2);
  assert.equal(changed.recurrence.unit, 'week');
});

test('simple legacy edit keeps legacy semantics; advanced edit upgrades explicitly', () => {
  const initial = { repeat: 'weekly', due_date: '2026-12-20' };
  const legacy = draft('Call', { initial, enabled: false, manualRepeat: 'daily' });
  assert.equal(legacy.repeat, 'daily');
  assert.equal(legacy.recurrence, null);
  assert.equal(legacy.scheduledAt, '');
  const advanced = draft('Call', { initial, enabled: false, manualRepeat: 'every 3 days' });
  assert.equal(advanced.repeat, '');
  assert.equal(advanced.recurrence.interval, 3);
  assert.equal(advanced.dueDate, initial.due_date);
  assert.ok(advanced.scheduledAt);
  assert.ok(draft('Call', { initial, enabled: false, manualRepeat: 'every 0 days' }).repeatError);
});

test('conflicting explicit one-off and recurrence are not partially consumed', () => {
  const title = 'Call tomorrow every 3 days';
  const result = draft(title);
  assert.equal(result.title, title);
  assert.equal(result.scheduledAt, '');
  assert.equal(result.recurrence, null);
});

test('date field supports day-only input without interpreting bare numbers in a task title', () => {
  assert.deepEqual(parseTemporalField('15', 'deadline', reference), { dueDate: '2026-12-15' });
  assert.deepEqual(parseTemporalField('5-е', 'schedule', reference), {
    schedule: { at: '2027-01-05T10:00:00.000Z', hasTime: false },
  });
  assert.equal(draft('Lab 15').title, 'Lab 15');
  assert.equal(draft('Lab 15').scheduledAt, '');
  assert.ok(parseTemporalField('32', 'deadline', reference).error);
});

test('explicit commands combine with dates and preserve the original source offsets', () => {
  const raw = 'Проверить завтра %учёба p2 @blocked на 45 минут';
  const result = draft(raw);
  assert.equal(result.title, 'Проверить');
  assert.equal(result.priority, 'high');
  assert.equal(result.status, 'blocked');
  assert.equal(result.labels, 'учёба');
  assert.equal(result.estimateMinutes, 45);
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
  assert.equal(result.applied.length, 5);
  for (const span of result.applied) assert.equal(raw.slice(span.start, span.end), span.text);
});

test('all priority tokens are case-insensitive, bounded and rejectable', () => {
  for (const [command, priority] of [['p1','urgent'],['P2','high'],['p3','normal'],['P4','low']]) {
    const raw = 'Review ' + command;
    const result = draft(raw);
    assert.equal(result.title, 'Review');
    assert.equal(result.priority, priority);
    assert.equal(draft(raw, {rejectedSpans: result.applied}).title, raw);
  }
  for (const raw of ['Review p10', 'Review "p1"', 'Review \\p1', 'Review https://example.com/p2'])
    assert.equal(draft(raw).title, raw);
});

test('manual priority and label override keep conflicting words literal', () => {
  const raw = 'Review p1 %work tomorrow';
  const result = draft(raw, {manualPriority:'low',manualLabels:'personal'});
  assert.equal(result.title, 'Review p1 %work');
  assert.equal(result.priority, 'low');
  assert.equal(result.labels, 'personal');
  assert.equal(result.scheduledAt, '2026-12-10T10:00:00.000Z');
});

test('labels are deduplicated and multiple independent labels remain selectable', () => {
  const raw = 'Review %work %personal %work';
  const result = draft(raw, {initial:{labels:'work'}});
  assert.equal(result.title, 'Review');
  assert.equal(result.labels, 'work, personal');
  const rejected = draft(raw, {rejectedSpans:[result.applied[1]]});
  assert.equal(rejected.title, 'Review %personal');
  assert.equal(rejected.labels, 'work');
});

test('legacy hash behavior, known label/status collisions and unknown mentions remain explicit', () => {
  assert.equal(draft('Review #docs').title, 'Review #docs');
  assert.equal(draft('Review #docs',{legacyLabels:true}).labels, 'docs');
  assert.equal(draft('Review @work',{knownLabels:['work']}).labels, 'work');
  const ambiguous = draft('Review @blocked',{knownLabels:['blocked']});
  assert.equal(ambiguous.title, 'Review @blocked');
  assert.equal(ambiguous.status, 'todo');
  assert.ok(ambiguous.diagnostics.some(({code})=>code==='ambiguous'));
  assert.equal(draft('Review @unknown').title, 'Review @unknown');
});

test('duration phrases support hours and minutes without inventing time or reminders', () => {
  const timed = draft('Read paper tomorrow 15:00 for 1h30m');
  assert.equal(timed.title, 'Read paper');
  assert.equal(timed.estimateMinutes, 90);
  assert.equal(timed.scheduledAt, '2026-12-10T13:00:00.000Z');
  assert.equal(draft('Review на 2 часа 15 минут').estimateMinutes, 135);
  for (const raw of ['Review for 25 hours','Review for 0m','Review for 1h75m','Review !18:00','Review +Анна']) {
    const result = draft(raw);
    assert.equal(result.title, raw);
    assert.equal(result.estimateMinutes, null);
    assert.equal(result.scheduledAt, '');
    assert.ok(result.diagnostics.length);
  }
});

test('trailing commands coexist with recurrence, but cannot splice a calendar clause', () => {
  const result = draft('Review every 3 days %work p2');
  assert.equal(result.title, 'Review');
  assert.equal(result.recurrence.interval, 3);
  assert.equal(result.labels, 'work');
  assert.equal(result.priority, 'high');
  const raw = 'Review tomorrow p2 at 16:00';
  const unsafe = draft(raw);
  assert.equal(unsafe.title, raw);
  assert.equal(unsafe.scheduledAt, '');
});

test('existing task names never activate commands and terminal recurrence is blocked', () => {
  const raw = 'Review tomorrow p1 %work @blocked';
  const literal = draft(raw,{enabled:false,initial:{priority:'low',labels:'old',status:'doing',estimate_minutes:20}});
  assert.equal(literal.title,raw);
  assert.equal(literal.priority,'low');
  assert.equal(literal.labels,'old');
  assert.equal(literal.status,'doing');
  assert.equal(literal.estimateMinutes,20);
  assert.ok(draft('Review every day @done').repeatError);
});

const scopeFixture = {
  projects: [{id:'work',title:'Work'}, {id:'study',title:'Study Area'}],
  sections: [
    {id:'next',title:'Next',data:{scope_type:'project',scope_id:'work'}},
    {id:'study-next',title:'Next',data:{scope_type:'project',scope_id:'study'}},
    {id:'global',title:'General',data:{scope_type:'global'}},
  ],
  scope:{project_id:'study',area_id:'area',subject_id:'subject'},
  sectionId:'study-next',
};

test('explicit project and compatible section commands preserve independent relations', () => {
  const raw='Review #project:Work /Next tomorrow p2';
  const result=draft(raw,{scopeOptions:scopeFixture});
  assert.equal(result.title,'Review');
  assert.equal(result.projectId,'work');
  assert.equal(result.sectionId,'next');
  assert.equal(result.priority,'high');
  const moved=draft('Review #project:Work',{scopeOptions:scopeFixture});
  assert.equal(moved.sectionId,'');
  const quoted=draft('Review #project:"Study Area" /Next',{scopeOptions:scopeFixture});
  assert.equal(quoted.projectId,'study');
  assert.equal(quoted.sectionId,'study-next');
});

test('scope command ambiguity, unknown references, manual selection and parent context stay literal', () => {
  const raw='Review #project:Work';
  for(const scopeOptions of [
    {...scopeFixture,projects:[]},
    {...scopeFixture,projects:[...scopeFixture.projects,{id:'work2',title:'Work'}]},
    {...scopeFixture,projectManual:true},
    {...scopeFixture,parentId:'parent'},
  ]){
    const result=draft(raw,{scopeOptions});
    assert.equal(result.title,raw);
    assert.equal(result.projectId,'study');
    assert.equal(result.sectionId,'study-next');
  }
  const rejected=draft(raw,{scopeOptions:scopeFixture});
  assert.equal(draft(raw,{scopeOptions:scopeFixture,rejectedSpans:rejected.applied}).projectId,'study');
  assert.equal(draft('Review /Missing',{scopeOptions:scopeFixture}).title,'Review /Missing');
  assert.equal(draft('Review #Work',{scopeOptions:scopeFixture,legacyLabels:true}).labels,'Work');
});

test('range duration is applied only when its whole schedule is accepted', () => {
  const raw='Call завтра с 14:00 до 15:30';
  const result=draft(raw);
  assert.equal(result.title,'Call');
  assert.equal(result.scheduledAt,'2026-12-10T12:00:00.000Z');
  assert.equal(result.estimateMinutes,90);
  assert.equal(draft(raw,{rejectedSpans:result.applied}).estimateMinutes,null);
  const manual=draft(raw,{manualSchedule:{at:'2026-12-10T16:00:00Z',hasTime:true}});
  assert.equal(manual.title,raw);
  assert.equal(manual.estimateMinutes,null);
  assert.ok(parseTemporalField('tomorrow 09:00-10:30','schedule',reference).error);
});

test('range and independent duration never silently override each other', () => {
  const raw='Call tomorrow 09:00-10:30 for 45m';
  const result=draft(raw);
  assert.equal(result.title,raw);
  assert.equal(result.estimateMinutes,null);
  assert.equal(result.scheduledAt,'');
  const rejected=draft(raw,{rejectedSpans:result.candidates.filter(c=>c.kind==='duration')});
  assert.equal(rejected.title,'Call for 45m');
  assert.equal(rejected.estimateMinutes,90);
});

test('smart parsing applies date and priority to long titles without losing literal text', () => {
  const title = 'Длинное название '.repeat(400).trim();
  const result = draft(title + ' 2090-01-10 p1');
  assert.equal(result.title, title);
  assert.equal(result.applied.length, 2);
  assert.ok(result.applied.some((candidate) => candidate.kind === 'schedule'));
  assert.ok(result.applied.some((candidate) => candidate.kind === 'priority'));
});


test('Sunday abbreviation works in quick add, explicit repeat and existing legacy drafts', () => {
  const quick = draft('Почта каждое вс');
  const manual = draft('Почта', {manualRepeat: 'каждое вс'});
  assert.equal(quick.title, 'Почта');
  assert.deepEqual(quick.recurrence, manual.recurrence);
  assert.deepEqual(quick.recurrence.weekdays, [7]);
  assert.equal(quick.scheduledAt, manual.scheduledAt);
  assert.equal(quick.scheduledAt, '2026-12-13T10:00:00.000Z');
  assert.equal(manual.repeatError, '');

  const initial = {repeat: 'каждое вс', due_date: '2026-12-13'};
  const unchanged = draft('Почта', {initial, enabled: false});
  assert.equal(unchanged.repeat, initial.repeat);
  assert.equal(unchanged.recurrence, null);
  assert.equal(unchanged.dueDate, initial.due_date);
  const legacyEdit = draft('Почта', {initial, enabled: false, manualRepeat: 'каждую сб'});
  assert.equal(legacyEdit.repeat, 'каждую сб');
  assert.equal(legacyEdit.recurrence, null);
  assert.equal(legacyEdit.repeatError, '');
});

test('date field, Quick Add and explicit repeat use the same structured rule and occurrence', () => {
  const phrase='каждое вс в 19:00';
  const quick=draft('Call '+phrase);
  const field=parseTemporalField(phrase,'schedule',reference);
  const overrides=temporalFieldOverrides(field,'schedule');
  const projected=draft('Call',{...overrides,manualSchedule:overrides.manualSchedule});
  assert.deepEqual(projected.recurrence,quick.recurrence);
  assert.equal(projected.scheduledAt,field.schedule.at);
  assert.equal(projected.scheduledAt,quick.scheduledAt);
  assert.equal(projected.hasTime,true);
  assert.equal(projected.repeatText,phrase);
  assert.ok(parseTemporalField(phrase,'deadline',reference).error);
  assert.ok(parseTemporalField('every mon at 8pm, tue at 9pm','schedule',reference).error);
});

test('date field explicitly replaces legacy or structured rule and resets stale schedule overrides', () => {
  const initial={repeat:'weekly',due_date:'2027-01-03',scheduled_at:'2026-12-10T10:00:00Z',scheduled_has_time:false};
  const field=parseTemporalField('every other fri','schedule',reference);
  const overrides=temporalFieldOverrides(field,'schedule');
  const projected=draft('Call',{initial,enabled:false,manualSchedule:{at:'2027-01-04T10:00:00Z',hasTime:false},...overrides});
  assert.equal(projected.repeat,'');
  assert.equal(projected.recurrence.interval,2);
  assert.deepEqual(projected.recurrence.weekdays,[5]);
  assert.equal(projected.scheduledAt,'2026-12-18T10:00:00.000Z');
  assert.equal(projected.dueDate,initial.due_date);
  const persisted={recurrence:projected.recurrence,scheduled_at:projected.scheduledAt,scheduled_has_time:false,due_date:initial.due_date};
  const moved=draft('Call',{initial:persisted,enabled:false,...temporalFieldOverrides(parseTemporalField('tomorrow','schedule',reference),'schedule')});
  assert.deepEqual(moved.recurrence,persisted.recurrence);
  assert.equal(moved.scheduledAt,'2026-12-10T10:00:00.000Z');
  const cleared=draft('Call',{initial:persisted,enabled:false,...temporalFieldOverrides(parseTemporalField('no date','schedule',reference),'schedule')});
  assert.equal(cleared.recurrence,null);
  assert.equal(cleared.scheduledAt,'');
  assert.equal(cleared.dueDate,initial.due_date);
});

test('legacy and structured status edits cannot bypass completion controls', () => {
  const legacy={repeat:'weekly',status:'todo',due_date:'2027-01-03'};
  const complete=draft('Call',{initial:legacy,enabled:false,manualStatus:'done'});
  assert.equal(complete.repeatError,'Complete a recurring task through its completion control.');
  const reopen=draft('Call',{initial:{...legacy,status:'done'},enabled:false,manualStatus:'todo'});
  assert.equal(reopen.repeatError,'Undo completion through the completion control.');
  assert.equal(draft('Call',{initial:legacy,enabled:false,manualStatus:'doing'}).repeatError,'');
});
