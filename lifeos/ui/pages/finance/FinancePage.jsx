import React, { useId, useMemo, useState } from 'react';
import { useHistoryPages } from './useHistoryPages.mjs';
import { BankHistory } from './BankHistory.jsx';
import { BankImport } from './BankImport.jsx';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import {
  ChevronRight,
  Plus,
  Download,
  ArrowUpRight,
  ArrowDownLeft,
  CalendarPlus,
  CalendarMinus,
  HandCoins,
  Wallet,
} from 'lucide-react';
import { useLocalDay } from '../../shared/lib/local-clock.mjs';
import { TransactionRows } from './TransactionRows.jsx';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { balanceEntry, balanceTitle } from './balance.mjs';
import { financeGroups, historyEntries } from './finance-model.mjs';
import styles from './FinancePage.module.css';

const views = [
  [false, 'Overview'],
  [true, 'History'],
];
const groupIcons = {
  monthly_expense: CalendarMinus,
  monthly_income: CalendarPlus,
  i_owe: Wallet,
  owed_to_me: HandCoins,
};

function FinanceGroup({ group, onAdd, onOpen }) {
  const { kind, type, label, add, items, totals } = group;
  const Glyph = groupIcons[type];
  const [collapsed, setCollapsed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const id = useId();
  const open = items.length > 0 && !collapsed;
  const visible = showAll ? items : items.slice(0, 5);
  const create = () => {
    setCollapsed(false);
    onAdd(kind, { data: { plan_type: type } });
  };
  return (
    <section className={styles.group} aria-label={label}>
      <div className={styles.heading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={items.length ? open : undefined}
          aria-controls={items.length ? id : undefined}
          onClick={items.length ? () => setCollapsed(!collapsed) : create}
        >
          <Glyph className={styles.symbol} size={19} aria-hidden="true" />
          <span className={styles.summary}>
            <span className={styles.label}>
              {label}
              {items.length > 0 && (
                <ChevronRight className={styles.chevron} size={15} aria-hidden="true" />
              )}
            </span>
            {totals.length > 0 && (!open || items.length > totals.length) && (
              <span className={styles.total}>
                {totals.map((amount) => (
                  <span key={amount}>{amount}</span>
                ))}
              </span>
            )}
          </span>
        </button>
        <button type="button" className="ghost-button" aria-label={'Add ' + add} onClick={create}>
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
      {items.length > 0 && (
        <AnimatedDisclosure open={open} id={id}>
          {visible.map(({ record, detail, amount, overdue }) => (
            <button
              type="button"
              key={record.id}
              className={styles.row}
              onClick={() => onOpen(kind, record)}
            >
              <span className={styles.text}>
                <span>{record.title}</span>
                {detail && <small className={overdue ? styles.overdue : undefined}>{detail}</small>}
              </span>
              <span className={styles.amount}>{amount}</span>
            </button>
          ))}
          {items.length > 5 && (
            <button
              className={'ghost-button ' + styles.more}
              type="button"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? 'Show less' : 'Show all ' + items.length}
            </button>
          )}
        </AnimatedDisclosure>
      )}
    </section>
  );
}

export function FinancePage({
  records,
  partial,
  query,
  onAdd,
  onOpen,
  areaId,
  historyCursors,
  bankHistory,
  onRefresh,
}) {
  const [history, setHistory] = useState(false);
  const [bank, setBank] = useState(false);
  const [importing, setImporting] = useState(false);
  const [visible, setVisible] = useState(30);
  const today = useLocalDay();
  const balance = balanceEntry(records.Metric, areaId);
  const pages = useHistoryPages(records, historyCursors, areaId);
  const groups = useMemo(
    () =>
      history ? [] : financeGroups({ FinancePlan: records.FinancePlan }, partial, query, today),
    [history, records.FinancePlan, partial, query, today],
  );
  const localHistory = history && !(bankHistory && bank);
  const { Expense, Income } = pages.records;
  const transactions = useMemo(
    () => (localHistory ? historyEntries([...(Expense || []), ...(Income || [])], query) : []),
    [localHistory, Expense, Income, query],
  );
  return (
    <div className={'data-view ' + styles.finance}>
      <button
        type="button"
        className={styles.balance}
        disabled={balance?.conflict}
        onClick={() => {
          if (!balance) return onRefresh?.();
          if (balance.record) return onOpen('Metric', balance.record);
          onAdd('Metric', { balanceKey: balance.createKey, data: { unit: 'RUB' } });
        }}
      >
        <span>{balanceTitle}</span>
        <strong>{balance ? balance.label : 'Retry'}</strong>
      </button>
      <div className={styles.navigation}>
        <SegmentedControl
          label="Finance view"
          value={history}
          options={views}
          onChange={setHistory}
        />
        <button type="button" onClick={() => setImporting(true)}>
          <Download size={16} aria-hidden="true" /> Import
        </button>
      </div>
      {importing && (
        <BankImport
          connected={bankHistory}
          areaId={areaId}
          records={pages.records}
          onClose={() => setImporting(false)}
          onRefresh={() => {
            setBank(false);
            setHistory(true);
            onRefresh?.();
          }}
        />
      )}
      {history ? (
        <>
          {bankHistory && (
            <SegmentedControl
              label="History source"
              value={bank}
              onChange={setBank}
              options={[
                [false, 'LifeOS'],
                [true, 'Banks'],
              ]}
            />
          )}
          {bankHistory && bank ? (
            <BankHistory query={query} areaId={areaId} today={today} />
          ) : (
            <section className={styles.history} aria-label="Operation history">
              <div className={styles.addOperations}>
                <button
                  type="button"
                  className="ghost-button"
                  aria-label="Add expense"
                  onClick={() => onAdd('Expense', {})}
                >
                  <ArrowUpRight size={16} aria-hidden="true" /> Expense
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  aria-label="Add income"
                  onClick={() => onAdd('Income', {})}
                >
                  <ArrowDownLeft size={16} aria-hidden="true" /> Income
                </button>
              </div>
              <TransactionRows
                rows={transactions.slice(0, visible)}
                today={today}
                onOpen={onOpen}
              />
              {pages.error && <p role="alert">Could not load additional operations. Try again.</p>}
              {pages.more && (
                <button
                  type="button"
                  className="ghost-button"
                  disabled={pages.busy}
                  onClick={pages.load}
                >
                  {pages.busy ? 'Loading…' : 'Load more history'}
                </button>
              )}
              {!transactions.length && <p className="planning-empty">No matching transactions.</p>}
              {transactions.length > visible && (
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setVisible(visible + 30)}
                >
                  Show more
                </button>
              )}
            </section>
          )}
        </>
      ) : (
        groups
          .filter((group) => group.type)
          .map((group) => (
            <FinanceGroup key={group.type} group={group} onAdd={onAdd} onOpen={onOpen} />
          ))
      )}
    </div>
  );
}
