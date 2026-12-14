import React, { useId, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { calendarBounds } from '../../config.mjs';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { financeGroups } from './finance-model.mjs';
import styles from './FinancePage.module.css';

function FinanceGroup({ group, onAdd, onOpen }) {
  const { kind, type, label, add, items, totals } = group;
  const [collapsed, setCollapsed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const id = useId();
  const open = items.length > 0 && !collapsed;
  const visible = showAll ? items : items.slice(0, 5);
  const create = () => {
    setCollapsed(false);
    onAdd(kind, type ? { data: { plan_type: type } } : {});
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
          <ChevronRight className={styles.chevron} size={16} aria-hidden="true" />
          <span>{label}</span>
          {totals.length > 0 && (!open || items.length > 1) && (
            <span className={styles.total}>{totals.join(' · ')}</span>
          )}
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

export function FinancePage({ records, partial, query, onAdd, onOpen }) {
  const groups = financeGroups(records, partial, query, calendarBounds().today);
  return (
    <div className={'data-view ' + styles.finance}>
      {groups.map((group) => (
        <FinanceGroup key={group.type || group.kind} group={group} onAdd={onAdd} onOpen={onOpen} />
      ))}
    </div>
  );
}
