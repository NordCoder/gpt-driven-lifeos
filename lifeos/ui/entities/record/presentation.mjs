import { moneyFormat } from '../../config.mjs';
import { moneyKinds } from '../../shared/config/record-labels.mjs';

export const display = (value) => {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number')
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
  return String(value);
};
export const statusText = (value) => String(value ?? '').replaceAll('_', ' ');
export const statusClass = (value) =>
  String(value || 'todo')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

export function summary(record, kind) {
  const data = record.data || {};
  if (kind === 'Task')
    return data.due_date ? `Due ${data.due_date}` : data.scheduled_at || 'No due date';
  if (kind === 'Project')
    return data.progress != null
      ? `${data.progress}% progress`
      : data.target_date || 'No target date';
  if (kind === 'JournalEntry' || kind === 'Review' || kind === 'Decision' || kind === 'Capture')
    return String(data.body || '').slice(0, 90) || 'No text';
  if (moneyKinds.has(kind)) return moneyFormat(data.amount_minor, data.currency);
  if (kind === 'Event') return data.start || 'No start time';
  if (kind === 'AutomationRun')
    return `${statusText(data.workflow || '')} · ${statusText(data.slot || '')}`;
  return (
    Object.values(data)
      .filter((x) => typeof x === 'string')
      .slice(0, 2)
      .join(' · ') || 'No details'
  );
}
