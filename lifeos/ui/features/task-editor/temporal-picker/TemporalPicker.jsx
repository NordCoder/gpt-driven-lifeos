import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, Repeat2, X } from 'lucide-react';
import { makeClock } from '../../../entities/task/intent/calendar.mjs';
import { TemporalFieldInput } from '../ui/TemporalFieldInput.jsx';
import { parseTemporalField, temporalFieldOverrides } from '../model/temporal-draft.mjs';
import { CalendarMonths } from './CalendarMonths.jsx';
import { scheduleOnDay } from './calendar-model.mjs';
import { calendarTaskCounts } from './calendar-load.mjs';
import { Spinner } from '../../../shared/ui/Spinner.jsx';
import styles from './TemporalPicker.module.css';

const unavailable = 'This local time is unavailable. Choose another time.';
const stopEnter = (event) => {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
};

export function TemporalPicker({
  kind,
  reference,
  taskRecords,
  excludeId,
  compact,
  project,
  onCancel,
  onConfirm,
  busy,
}) {
  // All overrides live here until the parent explicitly accepts the draft.
  // Merely opening, browsing, or dismissing cannot consume smart-title spans.
  const [overrides, setOverrides] = useState({});
  const [screen, setScreen] = useState('calendar');
  const [localError, setLocalError] = useState('');
  const [timeInput, setTimeInput] = useState(null);
  const [fieldValue, setFieldValue] = useState('');
  const draft = project(overrides);
  const schedule = { at: draft.scheduledAt, hasTime: draft.hasTime };
  const clock = useMemo(() => makeClock(reference), [reference]);
  const counts = useMemo(
    () => calendarTaskCounts(taskRecords, kind, clock, excludeId),
    [taskRecords, kind, clock, excludeId],
  );
  const local = schedule.at ? clock.local(new Date(schedule.at)) : null;
  const day = kind === 'deadline' ? draft.dueDate : local?.day || '';
  const time = schedule.hasTime ? local?.time || '' : '';
  const repeat = draft.repeatText;
  const error = localError || (kind === 'schedule' ? draft.repeatError : '');
  const title =
    screen === 'time'
      ? 'Time'
      : screen === 'repeat'
        ? 'Repeat'
        : kind === 'deadline'
          ? 'Deadline'
          : 'Scheduled';

  function setSchedule(next) {
    if (!next) {
      setLocalError(unavailable);
      return;
    }
    setLocalError('');
    if (next.at === schedule.at && next.hasTime === schedule.hasTime) return;
    setOverrides((current) => ({ ...current, manualSchedule: next }));
  }

  function chooseDay(value) {
    setFieldValue('');
    setLocalError('');
    setTimeInput(null);
    if (kind === 'deadline') {
      if (value !== day) setOverrides((current) => ({ ...current, manualDueDate: value }));
    } else if (!value) {
      setOverrides((current) => ({
        ...current,
        manualSchedule: { at: '', hasTime: false },
        manualRepeat: '',
      }));
    } else setSchedule(scheduleOnDay(value, schedule, reference));
  }

  function chooseTime(value) {
    setFieldValue('');
    setTimeInput(value);
    if (!value && !day) {
      setLocalError('');
      return;
    }
    if (day && value === time) {
      setLocalError('');
      return;
    }
    setSchedule(scheduleOnDay(day || clock.day, schedule, reference, value));
  }

  function chooseRepeat(value) {
    if (value === repeat) return;
    setFieldValue('');
    setLocalError('');
    setOverrides((current) => ({ ...current, manualRepeat: value }));
  }

  function applyText(confirm = false) {
    const result = parseTemporalField(fieldValue, kind, reference);
    if (result.error) {
      setLocalError(result.error);
      return;
    }
    const next = { ...overrides, ...temporalFieldOverrides(result, kind) };
    const projected = project(next);
    if (projected.repeatError && kind === 'schedule') {
      setLocalError(projected.repeatError);
      return;
    }
    setTimeInput(null);
    setFieldValue('');
    setLocalError('');
    setOverrides(next);
    if (confirm) onConfirm(next);
  }

  function done() {
    if (screen !== 'calendar') {
      setScreen('calendar');
      return;
    }
    if (fieldValue.trim()) applyText(true);
    else if (!error) onConfirm(overrides);
  }

  return (
    <div
      className={styles.picker + (compact ? '' : ' ' + styles.desktop)}
      data-temporal-picker={kind}
    >
      <header className={styles.heading}>
        <button
          type="button"
          className={'mobile-field-cancel ' + styles.cancel}
          aria-label={screen === 'calendar' ? 'Cancel' : 'Back to calendar'}
          onClick={screen === 'calendar' ? onCancel : () => setScreen('calendar')}
        >
          {screen === 'calendar' ? <X size={21} /> : <ChevronLeft size={22} />}
        </button>
        <strong>{title}</strong>
        <button
          type="button"
          data-temporal-confirm=""
          aria-busy={busy || undefined}
          className={styles.confirm}
          aria-label={screen === 'calendar' ? 'Done' : 'Done with ' + screen}
          disabled={busy || (screen === 'calendar' && Boolean(error) && !fieldValue.trim())}
          onClick={done}
        >
          {busy ? <Spinner /> : <Check size={22} aria-hidden="true" />}
        </button>
      </header>
      {screen === 'calendar' && (
        <>
          <TemporalFieldInput
            kind={kind}
            value={fieldValue}
            onChange={(value) => {
              setFieldValue(value);
              setLocalError('');
            }}
            onApply={() => applyText()}
          />
          <CalendarMonths
            kind={kind}
            selected={day}
            reference={reference}
            counts={counts}
            compact={compact}
            onSelect={chooseDay}
          />
          {kind === 'schedule' && (
            <div className={styles.properties}>
              <button
                type="button"
                aria-label="Time"
                onClick={() => {
                  setTimeInput(null);
                  setScreen('time');
                }}
              >
                <Clock size={20} aria-hidden="true" />
                <span>Time</span>
                <small>{time || 'None'}</small>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Repeat" onClick={() => setScreen('repeat')}>
                <Repeat2 size={20} aria-hidden="true" />
                <span>Repeat</span>
                <small>{repeat || 'None'}</small>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
      {screen === 'time' && (
        <div className={styles.subscreen}>
          <label className="quick-add-menu-label">
            Time (optional)
            <input
              type="time"
              aria-label="Scheduled time"
              value={timeInput ?? time}
              onChange={(event) => chooseTime(event.target.value)}
              onKeyDown={stopEnter}
            />
          </label>
          {!day && (
            <p className="planning-caption">Choosing a time schedules the task for today.</p>
          )}
          <button type="button" className={styles.choice} onClick={() => chooseTime('')}>
            No time
          </button>
        </div>
      )}
      {screen === 'repeat' && (
        <div className={styles.subscreen}>
          <label className="quick-add-menu-label">
            Repeat
            <input
              aria-label="Repeat rule"
              value={repeat}
              placeholder="Daily, weekly, every 3 days"
              maxLength={300}
              onChange={(event) => chooseRepeat(event.target.value)}
              onKeyDown={stopEnter}
            />
          </label>
          {['daily', 'weekly', 'monthly'].map((value) => (
            <button
              type="button"
              className={styles.choice}
              key={value}
              onClick={() => chooseRepeat(value)}
            >
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
          <button type="button" className={styles.choice} onClick={() => chooseRepeat('')}>
            No repeat
          </button>
          <p className="planning-caption">
            Moving an occurrence keeps its repeat rule unless you explicitly change it.
          </p>
        </div>
      )}
      {error && (
        <p className="task-editor-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
