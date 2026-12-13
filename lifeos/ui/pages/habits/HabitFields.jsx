import React from 'react';
import { changeSchedule } from '../../../domain/habit.mjs';
import { calendarBounds } from '../../config.mjs';

export function HabitFields({ habit, onChange }) {
  const rule = habit.rules.at(-1);
  const update = (change) => onChange(changeSchedule(habit, calendarBounds().today, change));
  return (
    <div className="habit-fields">
      <label className="field-label">
        After / where
        <input
          value={habit.cue}
          placeholder="After breakfast, at home"
          maxLength={240}
          onChange={(event) => onChange({ ...habit, cue: event.target.value })}
        />
      </label>
      <label className="field-label">
        Daily target
        <input
          type="number"
          min={1}
          max={9999}
          value={rule.target || ''}
          onChange={(event) => update({ target: Number(event.target.value) })}
        />
      </label>
      <div role="group" aria-label="Weekdays" className="habit-grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => (
          <button
            key={day}
            type="button"
            aria-pressed={Boolean(rule.days & (1 << i))}
            onClick={() => update({ days: rule.days ^ (1 << i) || rule.days })}
          >
            {day}
          </button>
        ))}
      </div>
    </div>
  );
}
