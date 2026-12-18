import { ChoiceParameter, NativeParameter } from '../../features/record-editor/Parameters.jsx';
import React, { useRef, useState } from 'react';
import { CalendarDays, ListChecks, FileUp, RefreshCw, X } from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { moneyFormat, calendarBounds } from '../../config.mjs';
import { parseStatement, previewImport, statementLimit } from './bank-import.mjs';
import styles from './FinancePage.module.css';

export function BankImport({ connected, areaId, records, onClose, onRefresh }) {
  const panel = useRef(null);
  const input = useRef(null);
  const [source, setSource] = useState(connected ? 'zenmoney' : 'sber');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [sent, setSent] = useState(0);
  const [batch, setBatch] = useState(null);
  const today = calendarBounds().today;
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const close = () => {
    if (!busy) {
      onClose();
      if (sent) onRefresh();
    }
  };
  useMobileSheet(panel, { desktop: true, onEscape: close });
  async function load(file) {
    setBusy(true);
    setError('');
    try {
      let result;
      if (file) {
        if (file.size > statementLimit) throw new Error('Choose a CSV smaller than 2 MiB.');
        const bytes = await file.arrayBuffer();
        let text;
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          text = new TextDecoder('windows-1251').decode(bytes);
        }
        result = parseStatement(text);
      } else {
        result = await api('bank_history', { from, to });
      }
      const rows = await previewImport(result.items, source, areaId, records);
      setPreview({ rows, skipped: result.skipped });
      setSelected(
        new Set(rows.filter((row) => !row.possibleDuplicate).map((row) => row.args.mutation_key)),
      );
    } catch (e) {
      setError(
        file
          ? e.message
          : e.code === 'LIMIT_EXCEEDED'
            ? 'Too much history. Try a shorter period.'
            : 'Could not load operations. Check the connection and dates.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy) return;
    const requests =
      batch ||
      preview.rows.filter((row) => selected.has(row.args.mutation_key)).map((row) => row.args);
    setBatch(requests);
    setBusy(true);
    setError('');
    try {
      for (let index = sent; index < requests.length; index++) {
        if (!panel.current) return;
        await api('create', requests[index]);
        setSent(index + 1);
      }
      if (!panel.current) return;
      onClose();
      onRefresh();
    } catch (e) {
      setError(
        e.code === 'IDEMPOTENCY_CONFLICT'
          ? 'This transaction was imported with other details. Check history before continuing.'
          : 'Import stopped. Retry continues from the first unconfirmed row.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop" onClick={close}>
      <div
        ref={panel}
        className={'editor-modal record-composer ' + styles.importPanel}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label="Import operations"
        onClick={(event) => event.stopPropagation()}
      >
        <SheetGrabber panel={panel} disabled={busy} onDismiss={close} />
        <button
          type="button"
          className="modal-close"
          aria-label="Close"
          disabled={busy}
          onClick={close}
        >
          <X size={18} />
        </button>
        <h2>Import operations</h2>
        <div className="record-composer-scroll">
          {!preview ? (
            <fieldset className="record-editor-fields" disabled={busy}>
              <ChoiceParameter icon={ListChecks} label="Source">
                <select
                  value={source}
                  onChange={(event) => {
                    setSource(event.target.value);
                    setError('');
                  }}
                >
                  {connected && <option value="zenmoney">Zenmoney</option>}
                  <option value="sber">Сбербанк · CSV</option>
                  <option value="alfa">Альфа-Банк · CSV</option>
                  <option value="bspb">БСПБ · CSV</option>
                  <option value="csv">Other CSV</option>
                </select>
              </ChoiceParameter>
              {source === 'zenmoney' ? (
                <>
                  <div className="parameter-strip">
                    <NativeParameter label="From" value={from} icon={CalendarDays}>
                      <input
                        type="date"
                        value={from}
                        max={to}
                        onChange={(e) => setFrom(e.target.value)}
                      />
                    </NativeParameter>
                    <NativeParameter label="To" value={to} icon={CalendarDays}>
                      <input
                        type="date"
                        value={to}
                        max={today}
                        onChange={(e) => setTo(e.target.value)}
                      />
                    </NativeParameter>
                  </div>
                  <button
                    className="ghost-button"
                    type="button"
                    disabled={!from || !to || from > to || to > today}
                    onClick={() => load()}
                  >
                    <BusyContent busy={busy}>
                      <RefreshCw size={16} /> Load operations
                    </BusyContent>
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Use a CSV with date, description and signed amount (− expense, + income), or
                    debit and credit. Currency defaults to RUB. Check transfers and duplicates
                    before importing.
                  </p>
                  <input
                    hidden
                    ref={input}
                    type="file"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void load(file);
                    }}
                  />
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => input.current.click()}
                  >
                    <BusyContent busy={busy}>
                      <FileUp size={16} /> Choose statement
                    </BusyContent>
                  </button>
                </>
              )}
            </fieldset>
          ) : (
            <>
              <p>
                {preview.rows.length} operations · {preview.skipped} skipped
              </p>
              {preview.rows.length > 0 && (
                <button
                  type="button"
                  className="ghost-button"
                  disabled={Boolean(batch)}
                  onClick={() =>
                    setSelected(
                      selected.size
                        ? new Set()
                        : new Set(
                            preview.rows
                              .filter((row) => !row.possibleDuplicate)
                              .map((row) => row.args.mutation_key),
                          ),
                    )
                  }
                >
                  {selected.size ? 'Clear selection' : 'Select new'}
                </button>
              )}
              {preview.rows.map(({ args, possibleDuplicate }) => {
                const { mutation_key: key, data, title, kind } = args;
                return (
                  <label key={key} className={styles.row}>
                    <input
                      type="checkbox"
                      checked={selected.has(key)}
                      disabled={Boolean(batch)}
                      onChange={() =>
                        setSelected((before) => {
                          const next = new Set(before);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                    />
                    <span className={styles.text}>
                      <span>{title}</span>
                      <small>
                        {data.date}
                        {possibleDuplicate ? ' · Possible duplicate' : ''}
                      </small>
                    </span>
                    <span className={styles.amount}>
                      {kind === 'Income' ? '+' : '−'}
                      {moneyFormat(data.amount_minor, data.currency)}
                    </span>
                  </label>
                );
              })}
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="cancel" disabled={busy} onClick={close}>
            {sent ? 'Close' : 'Cancel'}
          </button>
          {preview && (
            <button type="button" className="add" disabled={busy || !selected.size} onClick={save}>
              {busy
                ? sent + ' / ' + selected.size
                : batch
                  ? 'Retry ' + (selected.size - sent)
                  : 'Import ' + selected.size}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
