import { dsvFormat } from 'd3-dsv';
import { majorToMinor } from '../../config.mjs';
import { civilDay } from '../../entities/task/intent/calendar.mjs';

export const statementLimit = 2 * 1024 * 1024;
const invalid = () =>
  new Error(
    'Use a CSV statement with date, description and signed amount or separate debit and credit columns.',
  );
const clean = (value) => value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/gu, ' ');

function columns(cells) {
  const names = cells.map(clean);
  const index = (pattern) => names.findIndex((name) => pattern.test(name));
  return {
    date: index(/^(?:дата(?: и время)?(?: операции| транзакции| платежа)?|date|transaction date)$/),
    title: index(
      /^(?:описание(?: операции)?|назначение(?: платежа)?|детали(?: операции)?|наименование операции|получатель|description|payee|merchant)$/,
    ),
    amount: index(/^(?:сумма(?: операции| платежа)?(?:,? руб\.?)?|amount|signed amount)$/),
    debit: index(/^(?:расход|списание|дебет|сумма списания|debit|expense)$/),
    credit: index(/^(?:приход|зачисление|кредит|сумма зачисления|credit|income)$/),
    currency: index(/^(?:валюта(?: операции| платежа| счета)?|currency)$/),
    id: index(/^(?:идентификатор операции|номер операции|id операции|transaction id|id)$/),
    status: index(/^(?:статус(?: операции)?|status)$/),
  };
}

function transaction(row, keys) {
  const get = (key) => row[keys[key]]?.trim() || '';
  const raw = get('date').split(/[ T]/)[0];
  const iso = raw.replace(/^(\d{2})[./](\d{2})[./](\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || civilDay(...iso.split('-').map(Number)) !== iso) return;
  const title = get('title').replace(/\s+/gu, ' ');
  if (!title || title.length > 300) return;
  if (
    get('status') &&
    !/^(ok|успешно|проведена?|исполнен[ао]?|выполнен[ао]?|completed|posted|оплачено|успешная)$/iu.test(
      get('status'),
    )
  )
    return;
  const currency = (get('currency') || 'RUB')
    .toUpperCase()
    .replace(/^(РУБ\.?|RUR|₽|810|643)$/u, 'RUB');
  let signed = get('amount');
  if (keys.debit >= 0 && keys.credit >= 0) {
    const nonzero = (value) => value && !/^[+-]?0+(?:[.,]0+)?$/.test(value);
    const debit = nonzero(get('debit')),
      credit = nonzero(get('credit'));
    if (Boolean(debit) === Boolean(credit)) return;
    signed = debit ? '-' + get('debit').replace(/^[-−]/u, '') : get('credit');
  }
  signed = signed.replace(/^−/u, '-').replace(/\s+/gu, '');
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(signed)) return;
  const kind = signed.startsWith('-') ? 'Expense' : 'Income';
  const amount_minor = majorToMinor(signed.replace(/^[-+]/, ''), currency);
  return { kind, title, data: { date: iso, currency, amount_minor }, reference: get('id') };
}

export function parseStatement(text) {
  if (!text || text.length > statementLimit || text.includes('\0')) throw invalid();
  for (const separator of [';', ',', '\t']) {
    // parseRows never generates a function from untrusted header names.
    const rows = dsvFormat(separator).parseRows(text.replace(/^\uFEFF/u, ''));
    const header = rows.slice(0, 20).findIndex((row) => {
      const k = columns(row);
      return k.date >= 0 && k.title >= 0 && (k.amount >= 0 || (k.debit >= 0 && k.credit >= 0));
    });
    if (header < 0) continue;
    const keys = columns(rows[header]);
    const items = [];
    let skipped = 0;
    for (const row of rows.slice(header + 1)) {
      if (row.every((cell) => !cell.trim())) continue;
      let item;
      if (row.length === rows[header].length) {
        try {
          item = transaction(row, keys);
        } catch {
          item = null;
        }
      }
      if (!item) {
        skipped++;
        continue;
      }
      if (items.length >= 500) throw new Error('Choose a shorter period (up to 500 transactions).');
      items.push(item);
    }
    if (!items.length) throw invalid();
    return { items, skipped };
  }
  throw invalid();
}

function signature({ kind, title, data }) {
  return JSON.stringify([kind, data.date, data.currency, data.amount_minor, clean(title)]);
}

export async function previewImport(items, source, areaId, records) {
  const counts = new Map();
  const known = new Set([...(records.Expense || []), ...(records.Income || [])].map(signature));
  const seen = new Set();
  const preview = [];
  for (const item of items) {
    const key = signature(item);
    const n = counts.get(key) || 0;
    counts.set(key, n + 1);
    const identity = JSON.stringify([
      source,
      ...(item.reference ? ['id', item.reference] : [key, n]),
    ]);
    if (seen.has(identity)) throw new Error('Duplicate transaction ID. Check the statement.');
    seen.add(identity);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
    const mutation_key =
      'bank_' + Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
    const { kind, title, data } = item;
    preview.push({
      args: { kind, title, data, ...(areaId ? { area_id: areaId } : {}), mutation_key },
      possibleDuplicate: known.has(key) || n > 0,
    });
  }
  return preview;
}
