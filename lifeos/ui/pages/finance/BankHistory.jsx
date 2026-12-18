import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { calendarBounds, moneyFormat } from '../../config.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { NativeParameter } from '../../features/record-editor/Parameters.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import styles from './FinancePage.module.css';

// A bank feed has no LifeOS area assignments. Keep it separate from the
// editable ledger even when the owner has imported some of the same rows.
export function BankHistory({ query, areaId }) {
  const today = calendarBounds().today;
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  const range = from + '_' + to + '_' + reload;
  const pending = useRef(null);
  const valid = from && to && from <= to;
  useEffect(() => {
    if (!valid) return;
    let current = true;
    const timer = setTimeout(() => {
      if (pending.current?.range !== range)
        pending.current = { range, request: api('bank_history', { from, to }) };
      pending.current.request.then(
        ({ items, skipped }) => {
          if (current)
            setResult({
              range,
              items: [...items].sort((a, b) => b.data.date.localeCompare(a.data.date)),
              skipped,
            });
        },
        (error) => {
          if (current)
            setResult({
              range,
              error:
                error.code === 'LIMIT_EXCEEDED'
                  ? 'Too many operations. Narrow the date range.'
                  : 'Could not read bank history. Check the connection and retry.',
            });
        },
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [from, to, range, valid]);
  const response = result?.range === range ? result : null;
  const rows = response?.items?.filter((item) => matchesRecord(item, query)) || [];
  return (
    <section className={styles.history} aria-label="Bank history">
      <div className="parameter-strip">
        <NativeParameter label="From" value={from} icon={CalendarDays}>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </NativeParameter>
        <NativeParameter label="To" value={to} icon={CalendarDays}>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </NativeParameter>
        <button
          className="ghost-button"
          type="button"
          aria-label="Refresh bank history"
          disabled={!valid || !response}
          onClick={() => setReload((n) => n + 1)}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <p className="planning-caption">
        Zenmoney · All connected accounts{areaId ? ' · Includes operations outside this area' : ''}
      </p>
      {!valid ? (
        <p role="alert">Choose a valid date range.</p>
      ) : !response ? (
        <Spinner label="Loading bank history" />
      ) : response.error ? (
        <p role="alert">{response.error}</p>
      ) : (
        <>
          {rows.map((item) => (
            <div key={item.reference} className={styles.row}>
              <span className={styles.text}>
                <span>{item.title}</span>
                <small>{item.data.date}</small>
              </span>
              <span className={styles.amount} data-kind={item.kind}>
                {item.kind === 'Income' ? '+' : '−'}
                {moneyFormat(item.data.amount_minor, item.data.currency)}
              </span>
            </div>
          ))}
          {!rows.length && <p className="planning-empty">No matching bank operations.</p>}
          {response.skipped > 0 && (
            <p className="planning-caption">
              {response.skipped} transfers or unsupported entries excluded.
            </p>
          )}
        </>
      )}
    </section>
  );
}
