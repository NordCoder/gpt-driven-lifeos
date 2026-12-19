import React, { useId } from 'react';
import { moneyFormat } from '../../config.mjs';
import { historyDateLabel } from '../../shared/lib/planning-dates.mjs';
import styles from './FinancePage.module.css';

// Both sources are newest first. Only the local ledger has editable records.
export function TransactionRows({ rows, today, onOpen }) {
  const prefix = useId();
  const Row = onOpen ? 'button' : 'div';
  return rows.map((record, index) => {
    const { date, amount_minor, currency } = record.data;
    const day = prefix + date;
    return (
      <React.Fragment key={record.id ?? record.reference}>
        {rows[index - 1]?.data.date !== date && (
          <h2 className={styles.day} id={day}>
            <time dateTime={date}>{historyDateLabel(date, today)}</time>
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
            {moneyFormat(amount_minor, currency)}
          </span>
        </Row>
      </React.Fragment>
    );
  });
}
