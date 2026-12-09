import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overviewTasks} from './ui/overview.mjs';

const today = '2026-12-07';
const toLocalDate = value => (typeof value === 'string' ? value.slice(0, 10) : null);
const task = (id, data) => ({id, title: id, data});

test('overdue and today groups keep their composition and order', () => {
  const tasks = [
    task('overdue-1', {due_date: '2026-12-01'}),
    task('today-due', {due_date: today}),
    task('today-scheduled', {scheduled_at: '2026-12-07T09:30:00.000Z'}),
    task('undated', {}),
    task('overdue-and-scheduled', {due_date: '2026-12-02', scheduled_at: '2026-12-07T09:30:00.000Z'}),
    task('done', {due_date: '2026-12-01', status: 'done'}),
    task('completed', {due_date: today, status: 'completed'}),
    task('cancelled', {due_date: today, status: 'cancelled'}),
    task('future', {due_date: '2026-12-20'}),
  ];

  const {overdue, due} = overviewTasks(tasks, today, toLocalDate);

  assert.deepEqual(overdue.map(item => item.id), ['overdue-1', 'overdue-and-scheduled']);
  assert.deepEqual(due.map(item => item.id), ['today-due', 'today-scheduled']);
});

test('a task overdue by due date is never repeated in the today group', () => {
  const tasks = [task('both', {due_date: '2026-12-03', scheduled_at: '2026-12-06T09:00:00.000Z'})];
  const {overdue, due} = overviewTasks(tasks, '2026-12-06', toLocalDate);
  assert.deepEqual(overdue.map(item => item.id), ['both']);
  assert.deepEqual(due.map(item => item.id), []);
});

test('past scheduled dates are overdue even without a deadline', () => {
  const tasks = [
    task('missed-recurring', {scheduled_at: '2026-12-06T12:00:00+03:00', scheduled_has_time: false, repeat: 'каждое вс'}),
    task('missed-timed', {scheduled_at: '2026-12-06T09:30:00Z'}),
    task('deadline-today', {scheduled_at: '2026-12-06T09:00:00Z', due_date: today}),
    task('deadline-future', {scheduled_at: '2026-12-06T09:00:00Z', due_date: '2026-12-20'}),
    task('both-past', {scheduled_at: '2026-12-06T09:00:00Z', due_date: '2026-12-05'}),
    task('today', {scheduled_at: today + 'T09:00:00Z'}),
    task('future', {scheduled_at: '2026-12-08T09:00:00Z'}),
    task('undated', {}),
    task('done', {scheduled_at: '2026-12-06T09:00:00Z', status: 'done'}),
    task('cancelled', {scheduled_at: '2026-12-06T09:00:00Z', status: 'cancelled'}),
    {...task('archived', {scheduled_at: '2026-12-06T09:00:00Z'}), archived_at: today},
  ];

  const {overdue, due} = overviewTasks(tasks, today, toLocalDate);
  assert.deepEqual(overdue.map(item => item.id), [
    'missed-recurring', 'missed-timed', 'deadline-today', 'deadline-future', 'both-past',
  ]);
  assert.deepEqual(due.map(item => item.id), ['today']);
});
