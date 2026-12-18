import { currencyDigits, moneyFormat, majorToMinor } from '../../config.mjs';

export const balanceTitle = 'Estimated Balance';

export function isBalance(record) {
  return (
    record?.kind === 'Metric' &&
    record.title === balanceTitle &&
    !record.project_id &&
    /^[A-Z]{3}$/.test(record.data?.unit)
  );
}

// A Metric stores a signed value in the displayed unit. Transactions use minor units.
export function balanceAmount(value, unit) {
  const input = String(value).trim().replace(/\s/g, '').replace('−', '-');
  const digits = currencyDigits(unit);
  const magnitude = input.replace(/^[+-]/, '');
  const minor = /^0+([.,]0+)?$/.test(magnitude) ? 0 : majorToMinor(magnitude, unit);
  const signed = input.startsWith('-') ? -minor : minor;
  const amount = signed / 10 ** digits;
  if (Math.abs(amount) > 1e12) throw Error('Invalid balance');
  return { value: amount, label: moneyFormat(signed, unit) };
}

export function balanceEntry(metrics, areaId) {
  const matches = metrics?.filter(
    (record) => isBalance(record) && (record.area_id || null) === (areaId || null),
  );
  if (!matches) return null;
  const current = matches.filter((record) => !record.archived_at);
  if (current.length > 1) return { conflict: true, label: 'Multiple balances' };
  const [record] = current;
  if (!record) {
    // All clients starting from the same empty state share a creation key.
    const previous = matches.sort((a, b) => b.archived_at.localeCompare(a.archived_at))[0];
    return { label: '—', createKey: 'balance_' + (previous?.id || areaId || 'global') };
  }
  try {
    return { record, label: balanceAmount(record.data.value, record.data.unit).label };
  } catch {
    return { record, label: '—' };
  }
}
