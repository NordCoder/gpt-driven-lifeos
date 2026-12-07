import React, { useState } from 'react';
import { localDate as dateKey } from '../../config.mjs';
import { todayKey as localDate } from '../../shared/lib/dates.mjs';

export function CalendarPage({ records, onOpen, onAdd, loading = false }) {
  const [offset, setOffset] = useState(0),
    [mode, setMode] = useState('events');
  const now = new Date(),
    month = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const dateLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const data = mode === 'events' ? (records.Event ?? []) : (records.Task ?? []);
  const byDay = new Map();
  for (const record of data) {
    const key = mode === 'events' ? dateKey(record.data.start) : record.data.due_date;
    if (!key) continue;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(record);
  }
  return (
    <section className="calendar-view" aria-busy={loading || undefined}>
      {loading && (
        <p className="calendar-loading" role="status">
          Loading calendar…
        </p>
      )}
      <div className="view-toolbar">
        <div className="toolbar-actions" role="group" aria-label="Calendar view">
          <button
            className="cancel"
            aria-pressed={mode === 'events'}
            onClick={() => setMode('events')}
          >
            Events
          </button>
          <button
            className="cancel"
            aria-pressed={mode === 'deadlines'}
            onClick={() => setMode('deadlines')}
          >
            Deadlines
          </button>
        </div>
        <div className="toolbar-actions">
          <button
            className="cancel"
            aria-label="Previous month"
            onClick={() => setOffset(offset - 1)}
          >
            ‹
          </button>
          <h2>{dateLabel}</h2>
          <button className="cancel" aria-label="Next month" onClick={() => setOffset(offset + 1)}>
            ›
          </button>
          <button
            className="add"
            aria-label={mode === 'events' ? 'Add event' : 'Add task'}
            onClick={() => onAdd(mode === 'events' ? 'Event' : 'Task')}
          >
            +
          </button>
        </div>
      </div>
      <div className="month-scroll">
        <div className="month-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
            <strong key={day}>{day}</strong>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const date = new Date(start);
            date.setDate(start.getDate() + i);
            const key = dateKey(date.toISOString());
            return (
              <div
                key={key}
                className={
                  'month-day' +
                  (date.getMonth() !== month.getMonth() ? ' outside' : '') +
                  (key === localDate() ? ' current' : '')
                }
              >
                <time dateTime={key}>{date.getDate()}</time>
                {(byDay.get(key) ?? []).map((record) => (
                  <button key={record.id} onClick={() => onOpen(record.kind, record)}>
                    {record.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
