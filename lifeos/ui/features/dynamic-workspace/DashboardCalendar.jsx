import React, { useState } from 'react';
import { localDate, getValue } from '../../config.mjs';
import {
  monthAtOffset,
  monthDays,
  monthLabel,
  dayLabel,
} from '../../shared/lib/planning-dates.mjs';
import { DateNavigation } from '../../shared/ui/DateNavigation.jsx';

export function DashboardCalendar({ block, rows, onOpen }) {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(null);
  const now = new Date();
  const month = monthAtOffset(now, offset);
  const days = monthDays(month);
  const today = localDate(now.toISOString());
  const active = selected || (offset === 0 ? today : localDate(month.toISOString()));
  const grouped = new Map();
  let undated = 0;
  for (const row of rows) {
    const key = localDate(getValue(row, block.date_field, block.formulas));
    if (!key) {
      undated++;
      continue;
    }
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(row);
  }
  const move = (value) => {
    setOffset(value);
    setSelected(null);
  };
  return (
    <div className="dashboard-calendar">
      <div className="planning-toolbar">
        <span>{monthLabel(month)}</span>
        <DateNavigation
          unit="month"
          currentLabel="This month"
          onPrevious={() => move(offset - 1)}
          onCurrent={() => move(0)}
          onNext={() => move(offset + 1)}
        />
      </div>
      <div className="dashboard-month">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => (
          <small key={index}>{day}</small>
        ))}
        {days.map(({ key, date, outside }) => (
          <button
            type="button"
            key={key}
            className={outside ? 'outside' : ''}
            aria-current={key === today ? 'date' : undefined}
            aria-pressed={key === active}
            aria-label={dayLabel(key) + ', ' + (grouped.get(key)?.length || 0) + ' records'}
            onClick={() => setSelected(key)}
          >
            {date.getDate()}
            <small>{grouped.get(key)?.length || ''}</small>
          </button>
        ))}
      </div>
      <h4>{dayLabel(active)}</h4>
      {(grouped.get(active) || []).map((row) => (
        <button
          key={row.id}
          className="dashboard-record-link"
          onClick={() => onOpen(row.kind, row)}
        >
          {row.title}
        </button>
      ))}
      {!grouped.get(active)?.length && <p className="planning-empty">No records on this day.</p>}
      {undated > 0 && <p className="planning-caption">{undated} records without a date.</p>}
    </div>
  );
}
