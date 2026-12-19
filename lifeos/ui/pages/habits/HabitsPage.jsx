import React, { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { calendarBounds, localDate } from '../../config.mjs';
import { monthDays, monthLabel, weekRangeLabel } from '../../shared/lib/planning-dates.mjs';
import { habitDay, newHabit } from '../../../domain/habit.mjs';
import { SegmentedControl } from '../../shared/ui/SegmentedControl.jsx';
import { useLocalDay } from '../../shared/lib/local-clock.mjs';
import { HabitCountEditor } from './HabitCountEditor.jsx';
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

function habitRecords(records) {
  const time = (row) => row.data.habit.reminder?.time || '24:00';
  return (records.Routine || [])
    .filter((row) => row.data.habit && !row.archived_at)
    .sort((a, b) => time(a).localeCompare(time(b)) || a.title.localeCompare(b.title));
}

export function HabitsPage({ records, onOpen, onAdd, tracker }) {
  const today = useLocalDay();
  const [anchor, setAnchor] = useState(null);
  const [monthly, setMonthly] = useState(false);
  const date = new Date((anchor || today) + 'T12:00:00');
  const first = calendarBounds(date).weekStart;
  const days = monthly
    ? monthDays(date)
        .filter((item) => !item.outside)
        .map((item) => item.key)
    : Array.from({ length: 7 }, (_, i) => shift(first, i, false));
  const habits = habitRecords(records);
  const current = days.includes(today);
  const create = () => onAdd('Routine', { data: { habit: newHabit(today) } });

  return (
    <section className="browse-list habits" data-period={monthly ? 'month' : 'week'}>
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
          aria-description="Return to today"
          title="Return to today"
        >
          {monthly
            ? monthLabel(date)
            : weekRangeLabel(dateFor(first), dateFor(days[6]), Number(today.slice(0, 4)))}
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
      <div className="habit-list">
        {!habits.length && (
          <button className="habit-create" type="button" aria-label="New habit" onClick={create}>
            <Plus size={18} aria-hidden="true" />
            Add your first habit
          </button>
        )}
        {!monthly && habits.length > 0 && (
          <div className="habit-weekdays" aria-hidden="true">
            <div className="habit-grid">
              {days.map((day, index) => (
                <time dateTime={day} key={day} aria-current={day === today ? 'date' : undefined}>
                  {weekdays[index]}
                  <span>{Number(day.slice(-2))}</span>
                </time>
              ))}
            </div>
          </div>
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
                weekly={!monthly}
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
              <HabitDays {...{ row, cells, monthly, today, locked, active, tracker }} />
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

function HabitDays({ row, cells, monthly, today, locked, active, tracker }) {
  const [edit, setEdit] = useState(null);
  const trigger = useRef(null);
  return (
    <div className="habit-grid">
      {edit && (
        <HabitCountEditor
          entry={edit}
          title={row.title}
          stale={locked || row.revision !== edit.revision || edit.day > today}
          returnFocus={trigger}
          onClose={() => setEdit(null)}
          onSave={(value) => {
            if (value !== edit.count) tracker.log(row, edit.day, value);
            setEdit(null);
          }}
        />
      )}
      {monthly &&
        weekdays.map((day) => (
          <span key={day} aria-hidden="true">
            {day}
          </span>
        ))}
      {cells.map(({ day, count, planned, done, target }, index) => {
        const current = day === today;
        const counted = target > 1 || count > 1;
        const log = !counted && !monthly && current && active && planned;
        const label = day + ' · ' + row.title + ' · ' + count + ' / ' + target;
        const scheduled = planned || count > 0;
        return (
          <button
            key={day}
            type="button"
            aria-label={log ? 'Log ' + row.title : label}
            title={label}
            aria-pressed={done}
            aria-haspopup={counted ? 'dialog' : undefined}
            aria-current={current ? 'date' : undefined}
            data-planned={scheduled}
            data-future={day > today || undefined}
            data-progress={count > 0 && !done ? 'partial' : undefined}
            disabled={locked || day > today || !scheduled}
            style={
              monthly && !index
                ? { gridColumnStart: ((dateFor(day).getDay() + 6) % 7) + 1 }
                : undefined
            }
            onClick={(event) => {
              if (!counted) return tracker.log(row, day, done ? 0 : 1);
              trigger.current = event.currentTarget;
              setEdit({ day, count, target, revision: row.revision });
            }}
          >
            <span className="habit-mark">
              {monthly ? (
                Number(day.slice(-2))
              ) : done ? (
                <Check size={16} />
              ) : (
                count || (log && <Plus size={16} />)
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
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
  weekly = false,
}) {
  const details = [habit.reminder?.time, habit.cue];
  if (!active) details.push(row.data.status);
  else if (planned?.length > 1)
    details.push(planned.filter((cell) => cell.done).length + '/' + planned.length + ' days');
  const subtitle = details.filter(Boolean).join(' · ');
  return (
    <div className="habit-heading">
      <button
        className="habit-title"
        disabled={Boolean(operation)}
        onClick={() => onOpen('Routine', row)}
      >
        <span className="browse-row-label">
          {row.title}
          {subtitle && <small>{subtitle}</small>}
        </span>
      </button>
      {operation && !operation.saving ? (
        <button className="ghost-button" onClick={() => tracker.retry(row.id)}>
          Retry
        </button>
      ) : active && current && state.planned && (!weekly || state.target > 1) ? (
        <HabitActions
          title={row.title}
          state={state}
          saving={Boolean(operation?.saving)}
          log={(value) => tracker.log(row, today, value)}
        />
      ) : (
        operation?.saving && <Spinner label="Saving habit" />
      )}
    </div>
  );
}

function HabitActions({ title, state, saving, log }) {
  const multiple = state.target > 1;
  const progress = state.count + '/' + state.target;
  return (
    <div className="habit-actions">
      {multiple && (
        <button
          className="browse-group-add"
          aria-label={'Decrease ' + title}
          disabled={saving || !state.count}
          onClick={() => log(state.count - 1)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
      )}
      <button
        className="browse-group-add habit-check"
        aria-label={'Log ' + title}
        aria-description={multiple ? progress : undefined}
        aria-pressed={state.done}
        aria-busy={saving}
        disabled={saving || (state.done && multiple)}
        onClick={() => log(state.done ? 0 : state.count + 1)}
      >
        {multiple && <span className="habit-count">{progress}</span>}
        <span className="habit-status">
          {saving ? (
            <Spinner label="Saving habit" />
          ) : state.done ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Plus size={16} aria-hidden="true" />
          )}
        </span>
      </button>
    </div>
  );
}

export function habitsForDay(records, today, matches) {
  return habitRecords(records).filter(
    (row) =>
      row.data.status === 'active' && matches(row) && habitDay(row.data.habit, today).planned,
  );
}

export function TodayHabits({ rows, tracker, today, onOpen }) {
  if (!rows.length) return null;
  return (
    <section className="today-group today-habits">
      <h2>Habits</h2>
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
