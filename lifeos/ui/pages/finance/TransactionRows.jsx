import React, { useId } from 'react';
import { historyDateLabel } from '../../shared/lib/planning-dates.mjs';
import styles from './FinancePage.module.css';

// Both sources are newest first. Only the local ledger has editable records.
export function TransactionRows({ rows, today, onOpen }) {
  const prefix = useId();
  const Row = onOpen ? 'button' : 'div';
  return rows.map(({ record, due, amount }, index) => {
    const day = prefix + due;
    return (
      <React.Fragment key={record.id ?? record.reference}>
        {rows[index - 1]?.due !== due && (
          <h2 className={styles.day} id={day}>
            <time dateTime={due}>{historyDateLabel(due, today)}</time>
          </h2>
        )}
        <Row
          className={styles.row}
          aria-describedby={day}
          type={onOpen ? 'button' : undefined}
          onClick={onOpen ? () => onOpen(record.kind, record) : undefined}
        >
          <span className={styles.text}>
            <span>{record.title}</span>
            {record.data.category && <small>{record.data.category}</small>}
          </span>
          <span className={styles.amount} data-kind={record.kind}>
            {record.kind === 'Income' ? '+' : '−'}
            {amount}
          </span>
        </Row>
      </React.Fragment>
    );
  });
}
