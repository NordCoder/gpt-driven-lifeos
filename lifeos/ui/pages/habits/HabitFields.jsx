import React from 'react';
import { Bell, Target, MapPin } from 'lucide-react';
import { NativeParameter } from '../../features/record-editor/Parameters.jsx';
import { changeSchedule } from '../../../domain/habit.mjs';
import { calendarBounds } from '../../config.mjs';

export function HabitFields({ habit, onChange }) {
  const rule = habit.rules.at(-1);
  const update = (change) => onChange(changeSchedule(habit, calendarBounds().today, change));
  return (
    <div className="habit-fields">
      <div className="parameter-strip">
        <NativeParameter label="After / where" icon={MapPin} value={habit.cue}>
          <input
            value={habit.cue}
            placeholder="After breakfast, at home"
            maxLength={240}
            onChange={(event) => onChange({ ...habit, cue: event.target.value })}
          />
        </NativeParameter>
        <NativeParameter label="Daily target" icon={Target} value={'Target ' + (rule.target || '')}>
          <input
            type="number"
            min={1}
            max={9999}
            value={rule.target || ''}
            onChange={(event) => update({ target: Number(event.target.value) })}
          />
        </NativeParameter>
        <NativeParameter label="Reminder time" icon={Bell} value={habit.reminder?.time}>
          <input
            type="time"
            value={habit.reminder?.time || ''}
            onChange={(event) => {
              const next = { ...habit };
              if (event.target.value)
                next.reminder = {
                  time: event.target.value,
                  zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                };
              else delete next.reminder;
              onChange(next);
            }}
          />
        </NativeParameter>
      </div>
      {habit.reminder && <small>{habit.reminder.zone} · Enable notifications in Reminders</small>}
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
