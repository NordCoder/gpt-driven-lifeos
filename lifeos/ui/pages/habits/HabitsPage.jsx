import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { calendarBounds, localDate } from '../../config.mjs';
import { monthDays, monthLabel, weekRangeLabel } from '../../shared/lib/planning-dates.mjs';
import { habitDay, newHabit } from '../../../domain/habit.mjs';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';

const periods = [
  [false, 'Week'],
  [true, 'Month'],
];
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function shift(day, offset, monthly) {
  const date = new Date(day + 'T12:00:00');
  if (monthly) date.setMonth(date.getMonth() + offset, 1);
  else date.setDate(date.getDate() + offset);
  return localDate(date.toISOString());
}

export function HabitsPage({ records, onOpen, onAdd, tracker }) {
  const [today, setToday] = useState(() => calendarBounds().today);
  const [anchor, setAnchor] = useState(null);
  const [monthly, setMonthly] = useState(false);
  useEffect(() => {
    const update = () => setToday(calendarBounds().today);
    const timer = setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const date = new Date((anchor || today) + 'T12:00:00');
  const first = calendarBounds(date).weekStart;
  const days = monthly
    ? monthDays(date)
        .filter((item) => !item.outside)
        .map((item) => item.key)
    : Array.from({ length: 7 }, (_, i) => shift(first, i, false));
  const habits = (records.Routine || []).filter((row) => row.data.habit && !row.archived_at);
  const current = days.includes(today);
  const create = () => onAdd('Routine', { data: { habit: newHabit(today) } });

  return (
    <section className="browse-list habits">
      <div className="habit-toolbar">
        <SegmentedControl
          label="Habit period"
          value={monthly}
          options={periods}
          onChange={(next) => {
            if (current) setAnchor(null);
            setMonthly(next);
          }}
        />
        {habits.length > 0 && (
          <button
            type="button"
            className="browse-group-add"
            aria-label="New habit"
            onClick={create}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="browse-group-heading">
        <button
          className="browse-group-add"
          aria-label="Previous period"
          onClick={() => setAnchor(shift(anchor || today, monthly ? -1 : -7, monthly))}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          className="habit-period"
          onClick={() => setAnchor(null)}
          aria-label="Return to today"
        >
          {monthly
            ? monthLabel(date)
            : weekRangeLabel(new Date(first + 'T12:00:00'), new Date(days[6] + 'T12:00:00'))}
        </button>
        <button
          className="browse-group-add"
          aria-label="Next period"
          disabled={current}
          onClick={() => setAnchor(shift(anchor || today, monthly ? 1 : 7, monthly))}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="browse-card">
        {!habits.length && (
          <button className="habit-create" type="button" aria-label="New habit" onClick={create}>
            <Plus size={18} aria-hidden="true" />
            Add your first habit
          </button>
        )}
        {habits.map((row) => {
          const operation = tracker.operations.get(row.id);
          const habit =
            operation?.saving && operation.args.expected_revision === row.revision
              ? operation.args.data.habit
              : row.data.habit;
          const state = habitDay(habit, today);
          const active = row.data.status === 'active';
          const cells = days.map((day) => ({ day, ...habitDay(habit, day) }));
          const planned = cells.filter((cell) => cell.day <= today && cell.planned);
          const locked = Boolean(operation) || !active;
          return (
            <section className="habit-row" key={row.id}>
              <HabitHeading
                {...{
                  row,
                  habit,
                  operation,
                  active,
                  current,
                  state,
                  tracker,
                  today,
                  onOpen,
                  planned,
                }}
              />
              <div className="habit-grid">
                {weekdays.map((day) => (
                  <span key={day} aria-hidden="true">
                    {day}
                  </span>
                ))}
                {cells.map(({ day, count, planned, done, target }, index) => (
                  <button
                    key={day}
                    type="button"
                    aria-label={day + ' · ' + row.title + ' · ' + count + ' / ' + target}
                    aria-pressed={done}
                    aria-current={day === today ? 'date' : undefined}
                    disabled={locked || day > today || (!planned && !count)}
                    style={
                      monthly && !index
                        ? { gridColumnStart: ((dateFor(day).getDay() + 6) % 7) + 1 }
                        : undefined
                    }
                    onClick={() => tracker.log(row, day, done ? 0 : count + 1)}
                  >
                    {done ? <Check size={14} /> : count || Number(day.slice(-2))}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
function dateFor(day) {
  return new Date(day + 'T12:00:00');
}

function HabitHeading({
  row,
  habit,
  operation,
  active,
  current,
  state,
  tracker,
  today,
  onOpen,
  planned,
}) {
  return (
    <div className="habit-heading">
      <button
        className="browse-row"
        disabled={Boolean(operation)}
        onClick={() => onOpen('Routine', row)}
      >
        <span className="browse-row-label">
          {row.title}
          {(habit.reminder || habit.cue) && (
            <small>{[habit.reminder?.time, habit.cue].filter(Boolean).join(' · ')}</small>
          )}
        </span>
        {planned && (
          <small>
            {active
              ? planned.filter((cell) => cell.done).length + ' / ' + planned.length
              : row.data.status}
          </small>
        )}
      </button>
      {operation?.saving ? (
        <Spinner label="Saving habit" />
      ) : operation ? (
        <button className="ghost-button" onClick={() => tracker.retry(row.id)}>
          Retry
        </button>
      ) : (
        active &&
        current &&
        state.planned && (
          <>
            {state.target > 1 && (
              <button
                className="browse-group-add"
                aria-label={'Decrease ' + row.title}
                disabled={!state.count}
                onClick={() => tracker.log(row, today, state.count - 1)}
              >
                <Minus size={14} />
              </button>
            )}
            <button
              className="browse-group-add habit-check"
              aria-label={'Log ' + row.title}
              aria-pressed={state.done}
              disabled={state.done && state.target > 1}
              onClick={() => tracker.log(row, today, state.done ? 0 : state.count + 1)}
            >
              {state.done ? (
                <Check size={18} />
              ) : state.target > 1 ? (
                state.count + '/' + state.target
              ) : (
                <Plus size={16} />
              )}
            </button>
          </>
        )
      )}
    </div>
  );
}
export function TodayHabits({ records, tracker, today, onOpen, matches }) {
  const rows = (records.Routine || []).filter(
    (row) =>
      !row.archived_at &&
      row.data.status === 'active' &&
      row.data.habit &&
      matches(row) &&
      habitDay(row.data.habit, today).planned,
  );
  if (!rows.length) return null;
  return (
    <section className="today-group today-habits">
      <h3>Habits</h3>
      {rows.map((row) => {
        const operation = tracker.operations.get(row.id);
        const habit =
          operation?.saving && operation.args.expected_revision === row.revision
            ? operation.args.data.habit
            : row.data.habit;
        return (
          <HabitHeading
            key={row.id}
            {...{ row, habit, operation, tracker, today, onOpen }}
            active
            current
            state={habitDay(habit, today)}
          />
        );
      })}
    </section>
  );
}
