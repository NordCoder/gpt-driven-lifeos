import { taskLists } from '../../../domain/task-lists.mjs';
import { recordAppearance } from '../../../domain/appearance.mjs';
import { localDate } from '../../config.mjs';
import { clockLabel } from '../../shared/lib/planning-dates.mjs';
import { dueLabel, dueTone } from './dates.mjs';
import { taskScopeKind } from './query.mjs';
import { isOpenTask } from './status.mjs';

const labelColors = ['orange', 'purple', 'blue', 'green', 'pink', 'yellow', 'cyan'];
const priorities = new Set(['urgent', 'high', 'normal', 'low']);

export function taskLabels(value) {
  if (value == null || value === '') return [];
  return [
    ...new Set(
      String(value ?? '')
        .split(',')
        .map((label) => label.trim())
        .filter(Boolean),
    ),
  ];
}

// Stable presentation only: no mutation or new label storage contract.
export function labelColor(label) {
  let hash = 0;
  for (const char of String(label).normalize('NFC').toLowerCase()) {
    hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  }
  return labelColors[hash % labelColors.length];
}

export function taskPriority(value) {
  return priorities.has(value) ? value : 'normal';
}

// Estimates use the existing minute field, not a calendar event or a deadline.
export function taskDurationLabel(minutes) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) return '';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && hours + 'h', rest && rest + 'm'].filter(Boolean).join(' ');
}

export function taskDates(data = {}, now = new Date(), { archived = false, groupDay } = {}) {
  const dates = [];
  const open = isOpenTask({ data, archived_at: archived });
  const toneFor = (day) => (open ? dueTone(day, now) : 'far');
  if (data.due_date) {
    dates.push({
      key: 'deadline',
      date: data.due_date,
      title: 'Deadline',
      label: dueLabel(data.due_date, now),
      tone: toneFor(data.due_date),
    });
  }
  const scheduled = data.scheduled_at && localDate(data.scheduled_at);
  if (scheduled) {
    const time = data.scheduled_has_time === true ? clockLabel(data.scheduled_at) : '';
    const tone = toneFor(scheduled);
    // A missed clock time changes presentation, not the calendar day or deadline.
    const elapsed = tone === 'today' && time && Date.parse(data.scheduled_at) < +now;
    // A group heading supplies the scheduled day. Keep deadlines, other days and missed
    // appointments explicit, even when a task has both a schedule and a deadline.
    const grouped = scheduled === groupDay && !elapsed && tone !== 'overdue';
    dates.push({
      key: 'scheduled',
      date: scheduled,
      title: 'Scheduled',
      label: grouped ? time || 'All day' : dueLabel(scheduled, now) + (time ? ' · ' + time : ''),
      ...(time ? { time } : {}),
      tone: elapsed ? 'overdue' : tone,
    });
  }
  return dates;
}

// All task surfaces share the same date/status policy, including archive views.
export function taskRecordDates(record, now, groupDay) {
  return taskDates(record.data, now, { archived: Boolean(record.archived_at), groupDay });
}

// Source labels use the confirmed navigation catalog. A scoped task must not
// masquerade as an Inbox task just because its project is absent or unresolved.
export function taskDestination(record, catalog = {}, sections = []) {
  const data = record.data || {};
  const project = catalog.Project?.find((row) => row.id === record.project_id);
  const area =
    catalog.Area?.find((row) => row.id === record.area_id) ||
    taskLists.find((list) => list.id === record.area_id);
  const section = sections.find((row) => row.id === data.section_id);
  const kind = taskScopeKind(record);
  const name =
    kind === 'project'
      ? project?.title || 'Project'
      : kind === 'area'
        ? area?.title || 'Area'
        : kind === 'subject'
          ? 'Subject'
          : 'Inbox';
  const appearance = recordAppearance(kind === 'project' ? project : kind === 'area' ? area : null);
  return {
    kind,
    label: section?.title ? name + ' / ' + section.title : name,
    ...(appearance ? { appearance } : {}),
  };
}
