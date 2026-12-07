import { aggregate, getValue, groupRows, moneyFormat, selectRows } from '../../config.mjs';

export const defaultColumns = [{ field: 'title', label: 'Name' }];

export function blockRows(block, items, now = new Date()) {
  return selectRows(items, block, now);
}

export function formattedValue(value, column, row) {
  if (value == null || value === '') return '—';
  if (column.format === 'money') return moneyFormat(value, row.data?.currency);
  if (column.format === 'percent' || column.format === 'progress') {
    return typeof value === 'number' && Number.isFinite(value)
      ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value) + '%'
      : '—';
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function aggregateLabel(value, block) {
  if (value == null) return '—';
  if (block.value_field === 'data.amount_minor' && (block.aggregation ?? 'count') !== 'count') {
    const currency = block.filters?.find(
      (filter) => filter.field === 'data.currency' && filter.op === 'eq',
    )?.value;
    return moneyFormat(value, currency);
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export function chartPoints(rows, block) {
  return groupRows(rows, block).map(([label, items]) => ({
    label,
    value: aggregate(items, block),
  }));
}

export const columnValue = (row, column, block) => getValue(row, column.field, block.formulas);
