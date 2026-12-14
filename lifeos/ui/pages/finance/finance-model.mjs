import { isMonthly, nextMonthlyDate } from '../../../domain/finance.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { moneyFormat } from '../../config.mjs';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { planLabels } from '../../shared/config/record-labels.mjs';

const sections = [
  { type: 'monthly_income', add: 'monthly income' },
  { kind: 'Expense', label: 'Expenses', add: 'expense' },
  { kind: 'Income', label: 'Income', add: 'income' },
  { type: 'monthly_expense', add: 'monthly expense' },
  { type: 'i_owe', add: 'debt I owe' },
  { type: 'owed_to_me', add: 'debt owed to me' },
];

function dateText(date, today) {
  if (date === today) return 'Today';
  if (!date) return '';
  const year = date.slice(0, 4);
  return shortDateLabel(date) + (year === today.slice(0, 4) ? '' : ' ' + year);
}

function financeRow(record, today) {
  const { date, plan_type, closed, category, currency, amount_minor } = record.data;
  const monthly = isMonthly(plan_type);
  const due = monthly && !closed ? nextMonthlyDate(date, today) : date;
  const label = dateText(due, today);
  const status = closed
    ? monthly
      ? 'Stopped'
      : 'Settled'
    : monthly
      ? 'Next · ' + label
      : plan_type && due
        ? 'Due · ' + label
        : label;
  return {
    record,
    due,
    detail: [status, category].filter(Boolean).join(' · '),
    amount: moneyFormat(amount_minor, currency),
    overdue: Boolean(plan_type && !closed && due && due < today),
  };
}

function totalsByCurrency(items) {
  const totals = new Map();
  for (const {
    record: { data },
  } of items) {
    if (data.closed) continue;
    totals.set(data.currency, (totals.get(data.currency) || 0) + data.amount_minor);
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, value]) =>
      Number.isSafeInteger(value) ? moneyFormat(value, currency) : currency + ' total unavailable',
    );
}

export function financeGroups(records, partial, query, today) {
  return sections.map(({ kind = 'FinancePlan', type, label = planLabels[type], add }) => {
    const items = (records[kind] || [])
      .filter(
        (record) =>
          !record.archived_at &&
          (!type || record.data.plan_type === type) &&
          matchesRecord(record, query),
      )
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
