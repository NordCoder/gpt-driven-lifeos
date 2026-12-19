// Shared data-only configuration contract. No expressions, code, HTML or external assets.
export const COMPONENTS = ['table', 'list', 'board', 'calendar', 'chart', 'cards', 'text'];
export const FORMULAS = ['add', 'subtract', 'multiply', 'divide', 'percent'];
const own = (o, k) => Object.hasOwn(o, k);
const obj = (x) =>
  x !== null &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.getPrototypeOf(x) === Object.prototype;
const bad = (field) => {
  throw Object.assign(new Error('Invalid view configuration: ' + field), {
    lifeosCode: 'INVALID_ARGUMENT',
    field,
  });
};
const exact = (x, keys, field) => {
  if (!obj(x) || Object.keys(x).some((k) => !keys.includes(k))) bad(field);
};
const str = (x, n, field) => {
  if (typeof x !== 'string' || !x.trim() || x.length > n || x.includes('\0')) bad(field);
};
const field = (x) => {
  if (
    typeof x !== 'string' ||
    !/^(title|created_at|updated_at|data\.[a-z][a-z0-9_]{0,47}|calc\.[a-z][a-z0-9_]{0,47})$/.test(
      x,
    ) ||
    /\.(constructor|prototype|__proto__)$/.test(x)
  )
    bad('field');
};
const num = (x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e12;
const rid = (x) => typeof x === 'string' && /^los_[0-9a-f]{32}$/.test(x);
const scalar = (x) =>
  x === null || typeof x === 'boolean' || num(x) || (typeof x === 'string' && x.length <= 300);
function operand(x) {
  if (typeof x === 'number') {
    if (!num(x)) bad('formula operand');
  } else {
    field(x);
    if (x.startsWith('calc.')) bad('formula dependency');
  }
}
export function validateLayout(layout, kinds) {
  if (!Array.isArray(layout) || layout.length > 12) bad('layout');
  const keys = new Set(),
    refs = [];
  for (const b of layout) {
    exact(
      b,
      [
        'key',
        'type',
        'title',
        'span',
        'source',
        'columns',
        'sort',
        'filters',
        'group_by',
        'date_field',
        'value_field',
        'aggregation',
        'chart_type',
        'formulas',
        'text',
      ],
      'block',
    );
    if (typeof b.key !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(b.key) || keys.has(b.key))
      bad('block.key');
    keys.add(b.key);
    if (!COMPONENTS.includes(b.type)) bad('block.type');
    str(b.title, 100, 'block.title');
    if (own(b, 'span') && ![1, 2].includes(b.span)) bad('block.span');
    if (b.type === 'text') {
      exact(b, ['key', 'type', 'title', 'span', 'text'], 'text block');
      if (typeof b.text !== 'string' || b.text.length > 4000) bad('block.text');
      continue;
    }
    exact(
      b.source,
      ['kind', 'area_id', 'project_id', 'collection_id', 'query', 'plan_scope'],
      'source',
    );
    if (!kinds.includes(b.source.kind) || b.source.kind === 'WorkspacePage') bad('source.kind');
    for (const [k, target] of [
      ['area_id', 'Area'],
      ['project_id', 'Project'],
      ['collection_id', 'Collection'],
    ])
      if (own(b.source, k)) {
        if (!rid(b.source[k])) bad('source.' + k);
        refs.push({ id: b.source[k], kind: target, field: 'layout.source.' + k });
      }
    if (
      own(b.source, 'plan_scope') &&
      (b.source.kind !== 'Task' ||
        !['daily', 'weekly'].includes(b.source.plan_scope) ||
        Object.keys(b.source).some((k) => !['kind', 'plan_scope'].includes(k)))
    )
      bad('source.plan_scope');
    if ((b.source.kind === 'CollectionRecord') !== own(b.source, 'collection_id'))
      bad('source.collection_id');
    if (own(b.source, 'query')) str(b.source.query, 300, 'source.query');
    if (own(b, 'formulas')) {
      if (!Array.isArray(b.formulas) || b.formulas.length > 8) bad('formulas');
      const fkeys = new Set();
      for (const f of b.formulas) {
        exact(f, ['key', 'label', 'op', 'left', 'right'], 'formula');
        if (
          typeof f.key !== 'string' ||
          !/^[a-z][a-z0-9_]{0,47}$/.test(f.key) ||
          fkeys.has(f.key) ||
          ['constructor', 'prototype'].includes(f.key)
        )
          bad('formula.key');
        fkeys.add(f.key);
        str(f.label, 100, 'formula.label');
        if (!FORMULAS.includes(f.op)) bad('formula.op');
        operand(f.left);
        operand(f.right);
      }
    }
    if (own(b, 'columns')) {
      if (
        !Array.isArray(b.columns) ||
        b.columns.length > 41 ||
        b.columns.some((c) => !obj(c)) ||
        new Set(b.columns.map((c) => c.field)).size !== b.columns.length
      )
        bad('columns');
      for (const c of b.columns) {
        exact(c, ['field', 'label', 'format', 'width'], 'column');
        field(c.field);
        if (own(c, 'label')) str(c.label, 100, 'column.label');
        if (
          own(c, 'format') &&
          !['plain', 'percent', 'progress', 'badge', 'money'].includes(c.format)
        )
          bad('column.format');
        if (own(c, 'width') && (!Number.isInteger(c.width) || c.width < 80 || c.width > 600))
          bad('column.width');
      }
    }
    if (own(b, 'filters')) {
      if (!Array.isArray(b.filters) || b.filters.length > 12) bad('filters');
      for (const f of b.filters) {
        exact(f, ['field', 'op', 'value'], 'filter');
        field(f.field);
        if (
          ![
            'eq',
            'neq',
            'contains',
            'gte',
            'lte',
            'empty',
            'not_empty',
            'today',
            'this_week',
            'this_month',
            'before_today',
            'week_start',
          ].includes(f.op)
        )
          bad('filter.op');
        if (
          [
            'empty',
            'not_empty',
            'today',
            'this_week',
            'this_month',
            'before_today',
            'week_start',
          ].includes(f.op)
        ) {
          if (own(f, 'value')) bad('filter.value');
        } else if (!scalar(f.value)) bad('filter.value');
      }
    }
    if (own(b, 'sort')) {
      exact(b.sort, ['field', 'direction'], 'sort');
      field(b.sort.field);
      if (!['asc', 'desc'].includes(b.sort.direction)) bad('sort.direction');
    }
    for (const k of ['group_by', 'date_field', 'value_field']) if (own(b, k)) field(b[k]);
    if (b.type === 'board' && !b.group_by) bad('group_by');
    if (b.type === 'calendar' && !b.date_field) bad('date_field');
    if (['chart', 'cards'].includes(b.type)) {
      if (!['count', 'sum', 'avg'].includes(b.aggregation ?? 'count')) bad('aggregation');
      if ((b.aggregation ?? 'count') !== 'count' && !b.value_field) bad('value_field');
      if (b.type === 'chart' && !b.group_by && !b.date_field) bad('chart grouping');
      if (own(b, 'chart_type') && !['bar', 'line'].includes(b.chart_type)) bad('chart_type');
      if (
        b.value_field === 'data.amount_minor' &&
        (b.aggregation ?? 'count') !== 'count' &&
        !b.filters?.some(
          (f) => f.field === 'data.currency' && f.op === 'eq' && /^[A-Z]{3}$/.test(f.value),
        )
      )
        bad('currency filter required');
    }
  }
  return refs;
}
export function getValue(r, path, formulas = []) {
  if (!path) return null;
  const [p, k] = path.split('.');
  if (p === 'data') return own(r.data ?? {}, k) ? r.data[k] : null;
  if (p === 'calc') {
    const f = formulas.find((x) => x.key === k);
    if (!f) return null;
    const v = (x) => (typeof x === 'number' ? x : getValue(r, x));
    const a = v(f.left),
      b = v(f.right);
    if (!num(a) || !num(b)) return null;
    const result =
      f.op === 'add'
        ? a + b
        : f.op === 'subtract'
          ? a - b
          : f.op === 'multiply'
            ? a * b
            : b === 0
              ? null
              : f.op === 'divide'
                ? a / b
                : (a / b) * 100;
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  }
  return own(r, p) ? r[p] : null;
}
export function compare(a, b) {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), 'ru', { numeric: true });
}
export function matches(r, f, formulas, now = new Date(), dayOf = localDate) {
  const a = getValue(r, f.field, formulas),
    b = f.value;
  switch (f.op) {
    case 'eq':
      return a === b;
    case 'neq':
      return a !== b;
    case 'contains':
      return Array.isArray(a)
        ? a.includes(b)
        : typeof a === 'string' && a.toLocaleLowerCase().includes(String(b).toLocaleLowerCase());
    case 'gte':
      return a != null && typeof a === typeof b && compare(a, b) >= 0;
    case 'lte':
      return a != null && typeof a === typeof b && compare(a, b) <= 0;
    case 'today':
    case 'this_week':
    case 'this_month':
    case 'before_today':
    case 'week_start':
      return dateMatches(a, f.op, now, dayOf);
    case 'empty':
      return a == null || a === '' || (Array.isArray(a) && !a.length);
    case 'not_empty':
      return !(a == null || a === '' || (Array.isArray(a) && !a.length));
    default:
      return false;
  }
}
export function selectRows(rows, b, now = new Date(), dayOf = localDate) {
  let out = rows.filter((r) =>
    (b.filters ?? []).every((f) => matches(r, f, b.formulas, now, dayOf)),
  );
  if (b.sort)
    out = out.slice().sort((a, c) => {
      const x = getValue(a, b.sort.field, b.formulas),
        y = getValue(c, b.sort.field, b.formulas);
      return x == null || y == null
        ? compare(x, y)
        : compare(x, y) * (b.sort.direction === 'desc' ? -1 : 1);
    });
  return out;
}
export function aggregate(rows, b) {
  if ((b.aggregation ?? 'count') === 'count') return rows.length;
  const vals = rows
    .map((r) => getValue(r, b.value_field, b.formulas))
    .filter((x) => typeof x === 'number' && Number.isFinite(x));
  return vals.length
    ? vals.reduce((a, x) => a + x, 0) / (b.aggregation === 'avg' ? vals.length : 1)
    : null;
}
export function localDate(value) {
  if (typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (!Number.isFinite(+d)) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function groupRows(rows, b, dayOf = localDate) {
  const map = new Map();
  for (const r of rows) {
    const val =
      b.date_field && !b.group_by
        ? dayOf(getValue(r, b.date_field, b.formulas))
        : getValue(r, b.group_by, b.formulas);
    const k = val == null || val === '' ? '—' : Array.isArray(val) ? val.join(', ') : String(val);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return [...map.entries()].sort((a, c) => compare(a[0], c[0]));
}

// Relative filters are evaluated in the browser's local calendar, not UTC or elapsed hours.
export function calendarBounds(now = new Date()) {
  const d = new Date(now);
  const today = localDate(d.toISOString());
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const weekStart = localDate(d.toISOString());
  d.setDate(d.getDate() + 7);
  return { today, weekStart, weekEnd: localDate(d.toISOString()), month: today.slice(0, 7) };
}
export function dateMatches(value, op, now = new Date(), dayOf = localDate) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$)/.test(value)
  )
    return false;
  const inputDay = value.slice(0, 10),
    testDay = new Date(inputDay + 'T00:00:00Z');
  if (!Number.isFinite(+testDay) || testDay.toISOString().slice(0, 10) !== inputDay) return false;
  const day = dayOf(value);
  if (
    !day ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day + 'T00:00:00Z')) ||
    new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day
  )
    return false;
  const b = calendarBounds(now);
  return op === 'today'
    ? day === b.today
    : op === 'before_today'
      ? day < b.today
      : op === 'week_start'
        ? day === b.weekStart
        : op === 'this_week'
          ? day >= b.weekStart && day < b.weekEnd
          : op === 'this_month'
            ? day.slice(0, 7) === b.month
            : false;
}
// History rows reuse locale rules. Keep only the currency metadata, never
// amounts or formatted user data. Bound the cache even for arbitrary imported codes.
const currencyFormats = new Map();
const currencyFormatLimit = 32;

function currencyFormat(currency) {
  const cached = currencyFormats.get(currency);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat('ru-RU', { style: 'currency', currency });
  const result = { formatter, digits: formatter.resolvedOptions().maximumFractionDigits };
  if (currencyFormats.size >= currencyFormatLimit)
    currencyFormats.delete(currencyFormats.keys().next().value);
  currencyFormats.set(currency, result);
  return result;
}

export function moneyFormat(amount, currency) {
  if (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    typeof currency !== 'string' ||
    !/^[A-Z]{3}$/.test(currency)
  )
    return '—';
  try {
    const { formatter, digits } = currencyFormat(currency);
    // Intl can format a decimal string exactly, even near MAX_SAFE_INTEGER.
    return formatter.format(
      Number.isSafeInteger(amount) ? decimalAmount(amount, digits) : amount / 10 ** digits,
    );
  } catch {
    return `${amount} мин. ед. ${currency}`;
  }
}
// Use exact decimal parsing, never binary floating-point multiplication for a money write.
export function currencyDigits(currency) {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency))
    throw Error('Введите код валюты из трёх букв.');
  return currencyFormat(currency).digits;
}
export function minorToMajorInput(amount, currency) {
  if (amount == null) return '';
  if (!Number.isSafeInteger(amount) || amount < 0) throw Error('Некорректная сумма.');
  return decimalAmount(amount, currencyDigits(currency));
}

function decimalAmount(amount, digits) {
  const s = String(Math.abs(amount)).padStart(digits + 1, '0');
  return (amount < 0 ? '-' : '') + (digits ? s.slice(0, -digits) + '.' + s.slice(-digits) : s);
}
export function majorToMinor(value, currency) {
  const digits = currencyDigits(currency),
    v = String(value).trim();
  if (!/^\d{1,20}(?:[.,]\d+)?$/.test(v))
    throw Error('Введите положительную сумму без разделителей тысяч.');
  const [whole, decimals = ''] = v.split(/[.,]/);
  // A currency change can leave trailing zeroes from the previous currency.
  if (/[1-9]/.test(decimals.slice(digits)))
    throw Error('Слишком много знаков после запятой для ' + currency + '.');
  const result = BigInt(whole + decimals.slice(0, digits).padEnd(digits, '0'));
  if (result < 1n || result > BigInt(Number.MAX_SAFE_INTEGER))
    throw Error('Сумма вне допустимого диапазона.');
  return Number(result);
}
