import { localDate } from '../../config.mjs';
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

export function taskDates(data = {}) {
  const dates = [];
  if (data.due_date) {
    dates.push({
      key: 'deadline',
      date: data.due_date,
      title: 'Deadline',
      label: dueLabel(data.due_date),
      tone: dueTone(data.due_date),
    });
  }
  const scheduled = data.scheduled_at && localDate(data.scheduled_at);
  if (scheduled) {
    const tone = dueTone(scheduled);
    dates.push({
      key: 'scheduled',
      date: scheduled,
      title: 'Scheduled',
      label:
        tone === 'overdue'
          ? new Date(scheduled + 'T12:00:00').toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
            })
          : dueLabel(scheduled),
      tone: tone === 'overdue' ? 'far' : tone,
    });
  }
  return dates;
}
