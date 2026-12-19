import { isMonthly, nextMonthlyDate } from '../../../domain/finance.mjs';
import { firstOccurrence } from '../../../domain/recurrence.mjs';
import { recurrenceLabel } from '../../entities/task/recurrence-label.mjs';
import { makeClock, wallInstants } from '../../entities/task/intent/calendar.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { moneyFormat } from '../../config.mjs';
import { historyDateLabel } from '../../shared/lib/planning-dates.mjs';
import { planLabels } from '../../shared/config/record-labels.mjs';

const sections = [
  { type: 'monthly_income', add: 'recurring income' },
  { kind: 'Expense', label: 'Expenses', add: 'expense' },
  { kind: 'Income', label: 'Income', add: 'income' },
  { type: 'monthly_expense', add: 'recurring expense' },
  { type: 'i_owe', add: 'debt I owe' },
  { type: 'owed_to_me', add: 'debt owed to me' },
];

export function financeRow(record, today) {
  const { date, plan_type, closed, category, currency, amount_minor } = record.data;
  const monthly = isMonthly(plan_type);
  const rule = record.data.recurrence;
  let due = monthly && !closed ? nextMonthlyDate(date, today) : date;
  let ended = false;
  if (rule && !closed) {
    const clock = makeClock({ now: today + 'T12:00:00Z', zone: rule.zone });
    const [start] = wallInstants(today, '00:00', clock);
    const occurrence = firstOccurrence(rule, start || clock.instant.toISOString());
    due = occurrence.day;
    ended = occurrence.status === 'exhausted';
  }
  const label = historyDateLabel(due, today);
  const status = closed
    ? monthly
      ? 'Stopped'
      : 'Settled'
    : monthly
      ? ended
        ? 'Ended'
        : due
          ? 'Next · ' + label
          : 'Check schedule'
      : plan_type && due
        ? 'Due · ' + label
        : label;
  return {
    record,
    due,
    ended,
    detail: [status, monthly && (rule ? recurrenceLabel(rule) : 'Monthly'), category]
      .filter(Boolean)
      .join(' · '),
    amount: moneyFormat(amount_minor, currency),
    overdue: Boolean(plan_type && !closed && due && due < today),
  };
}

function totalsByCurrency(items) {
  const totals = new Map();
  for (const {
    record: { data },
    ended,
  } of items) {
    if (data.closed || ended) continue;
    // A weekly amount cannot be added to monthly amounts as a monthly total.
    if (data.recurrence && (data.recurrence.unit !== 'month' || data.recurrence.interval !== 1))
      return [];
    totals.set(data.currency, (totals.get(data.currency) || 0) + data.amount_minor);
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, value]) =>
      Number.isSafeInteger(value) ? moneyFormat(value, currency) : currency + ' total unavailable',
    );
}

function matchesEntry(record, query) {
  return !record.archived_at && matchesRecord(record, query);
}

// Keep transactions as records through filtering and ordering. The list
// formats amounts only for the rows that actually reach the screen.
export function historyEntries(records, query) {
  return records
    .filter((record) => matchesEntry(record, query))
    .sort(
      (a, b) =>
        (b.data.date || '').localeCompare(a.data.date || '') ||
        (b.created_at || '').localeCompare(a.created_at || ''),
    );
}

export function financeGroups(records, partial, query, today) {
  return sections.map(({ kind = 'FinancePlan', type, label = planLabels[type], add }) => {
    const items = (records[kind] || [])
      .filter((record) => (!type || record.data.plan_type === type) && matchesEntry(record, query))
      .map((record) => financeRow(record, today));
    items.sort((a, b) => {
      if (!type) return b.due.localeCompare(a.due);
      const closed = Number(Boolean(a.record.data.closed)) - Number(Boolean(b.record.data.closed));
      return closed || (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31');
    });
    return {
      kind,
      type,
      label,
      add,
      items,
      totals: partial?.[kind] ? [] : totalsByCurrency(items),
    };
  });
}
