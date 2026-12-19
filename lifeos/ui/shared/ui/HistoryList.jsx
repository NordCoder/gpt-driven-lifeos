import React, { useId } from 'react';
import { historyDateLabel, historyDays } from '../lib/planning-dates.mjs';
import { useLocalDay } from '../lib/local-clock.mjs';
import styles from './HistoryList.module.css';

export function HistoryList({ records, timestampOf, groupClassName = '', children }) {
  const prefix = useId();
  const today = useLocalDay();
  return historyDays(records, timestampOf).map(([day, items]) => (
    <section
      className={styles.group + ' ' + groupClassName}
      key={day}
      aria-labelledby={prefix + day}
    >
      <h2 id={prefix + day}>
        {day ? <time dateTime={day}>{historyDateLabel(day, today)}</time> : 'Date unknown'}
      </h2>
      {items.map(children)}
    </section>
  ));
}
