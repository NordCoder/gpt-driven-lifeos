import { localDate } from '../../config.mjs';
import { clockLabel } from '../../shared/lib/planning-dates.mjs';
import { dueLabel, dueTone } from './dates.mjs';

const labelColors = ['orange', 'purple', 'blue', 'green', 'pink', 'yellow', 'cyan'];
const priorities = new Set(['urgent', 'high', 'normal', 'low']);

export function taskLabels(value) {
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

export function taskDates(data = {}, now = new Date()) {
  const dates = [];
  if (data.due_date) {
    dates.push({
      key: 'deadline',
      date: data.due_date,
      title: 'Deadline',
      label: dueLabel(data.due_date, now),
      tone: dueTone(data.due_date, now),
    });
  }
  const scheduled = data.scheduled_at && localDate(data.scheduled_at);
  if (scheduled) {
    const tone = dueTone(scheduled, now);
    const time = data.scheduled_has_time === true ? clockLabel(data.scheduled_at) : '';
    dates.push({
      key: 'scheduled',
      date: scheduled,
      title: 'Scheduled',
      label: dueLabel(scheduled, now) + (time ? ' · ' + time : ''),
      ...(time ? { time } : {}),
      tone: tone === 'overdue' ? 'far' : tone,
    });
  }
  return dates;
}
