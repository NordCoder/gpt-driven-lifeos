import React, { useLayoutEffect, useRef, useState } from 'react';
import { Ban, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Sun } from 'lucide-react';
import { calendarShortcuts, monthGrid, monthKey, shiftMonth } from './calendar-model.mjs';
import { calendarKeyDay } from '../../../shared/ui/calendar-keys.mjs';
import styles from './CalendarMonths.module.css';

const MONTH_COUNT = 4;
const monthLabel = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayLabel = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  timeZone: 'UTC',
});
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const utcDate = (day) => new Date(day + 'T12:00:00Z');
const taskCountLabel = (count, kind) =>
  count +
  ' other ' +
  (kind === 'deadline' ? 'due' : 'scheduled') +
  ' task' +
  (count === 1 ? '' : 's');

// Scroll the date list first. scrollIntoView can also move the entire sheet,
// including the grabber, or the document behind an inline editor.
function revealDay(scroll, button) {
  const panel = scroll.closest(
    '.quick-add-popover.is-floating, .desktop-property-popover, .mobile-task-composer > .composer-fields',
  );
  const bounds = scroll.getBoundingClientRect();
  const day = button.getBoundingClientRect();
  const sticky = scroll.querySelector('[data-calendar-weekdays]');
  const top = sticky.getBoundingClientRect().bottom;
  const edge = panel?.getBoundingClientRect().bottom ?? bounds.bottom;
  let bottom = Math.min(bounds.bottom, edge) - 6;
  // A short landscape window may leave no complete row below the shortcuts.
  if (panel && bottom - top < day.height) {
    panel.scrollTop += Math.max(0, bounds.bottom - edge);
    bottom = bounds.bottom - 6;
  }
  if (day.top < top) scroll.scrollTop -= top - day.top;
  else if (day.bottom > bottom) scroll.scrollTop += day.bottom - bottom;
}

function firstVisibleMonth(scroll) {
  const top = scroll.firstElementChild.getBoundingClientRect().bottom;
  const grids = scroll.querySelectorAll('[data-calendar-month]');
  let first = grids[0];
  for (const grid of grids) {
    if (grid.getBoundingClientRect().top > top + 1) break;
    first = grid;
  }
  return first.dataset.calendarMonth;
}

export function CalendarMonths({ selected, reference, onSelect, kind, counts, compact }) {
  const shortcuts = calendarShortcuts(reference);
  const selectedMonth = monthKey(selected);
  const weekStart = reference.weekStart ?? 1;
  const [start, setStart] = useState(() => selectedMonth || monthKey(shortcuts.today));
  const scroll = useRef(null);
  const anchor = useRef(null);
  const [cursor, setCursor] = useState(null);
  const [caption, setCaption] = useState(start);
  const months = Array.from({ length: MONTH_COUNT }, (_, index) => shiftMonth(start, index))
    .filter(Boolean)
    .map((month) => monthGrid(month, weekStart));
  const last = months.at(-1)?.month;
  const previous = shiftMonth(start, -MONTH_COUNT) || shiftMonth(start, -1);
  const next = last && shiftMonth(last, 1);

  const tabDay =
    [cursor, selected, shortcuts.today].find((date) => {
      const month = monthKey(date);
      return month && month >= start && month <= last;
    }) || start;

  // Jump to dates entered outside the displayed range, but never reset a
  // user's manual browsing merely because the selected day is elsewhere.
  useLayoutEffect(() => {
    setCursor(null);
    if (!selectedMonth) return;
    setStart((current) => {
      const end = shiftMonth(current, MONTH_COUNT - 1) || '9999-12-01';
      return selectedMonth < current || selectedMonth > end ? selectedMonth : current;
    });
  }, [selected, selectedMonth]);

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    setCaption(start);
  }, [start]);

  useLayoutEffect(() => {
    const button = anchor.current;
    const viewport = scroll.current;
    if (!button || !viewport) return;
    if (cursor === tabDay) {
      button.focus({ preventScroll: true, focusVisible: true });
      revealDay(viewport, button);
      return;
    }
    // Positioning the parent popover happens after its children mount.
    const frame = requestAnimationFrame(() => revealDay(viewport, button));
    return () => cancelAnimationFrame(frame);
  }, [cursor, tabDay, start]);

  function openRange(month) {
    setCursor(null);
    setStart(month);
  }

  function move(event, day) {
    const nextDay = calendarKeyDay(event, day, weekStart);
    if (!nextDay) return;
    event.preventDefault();
    const month = monthKey(nextDay);
    if (month < start) setStart(month);
    if (month > last) setStart(shiftMonth(month, 1 - MONTH_COUNT));
    setCursor(nextDay);
  }

  const actions = [
    { label: 'Today', day: shortcuts.today, Icon: CalendarDays, tone: styles.todayShortcut },
    { label: 'Tomorrow', day: shortcuts.tomorrow, Icon: Sun, tone: styles.tomorrowShortcut },
    {
      label: 'Next week',
      day: shortcuts.nextWeek,
      Icon: CalendarPlus,
      tone: styles.weekShortcut,
    },
    { label: 'No date', day: shortcuts.noDate, Icon: Ban, tone: styles.clearShortcut },
  ];
  const weekdays = Array.from({ length: 7 }, (_, index) => {
    // 2026-01-05 is a Monday. The header uses the same week start as the grid.
    const date = new Date(Date.UTC(2026, 0, 5 + ((weekStart - 1 + index) % 7), 12));
    return weekdayLabel.format(date);
  });

  function selectShortcut(day) {
    if (day) openRange(monthKey(day));
    onSelect(day);
  }

  return (
    <div
      className={styles.picker + (compact ? '' : ' ' + styles.desktop)}
      data-calendar-kind={kind}
    >
      <div className={styles.shortcuts} aria-label="Quick dates" role="group">
        {actions.map(({ label, day, Icon, tone }) => (
          <button
            key={label}
            type="button"
            disabled={day === null}
            className={styles.shortcut}
            onClick={() => selectShortcut(day)}
          >
            <Icon className={tone} size={20} aria-hidden="true" />
            <span>{label}</span>
            {day && <small className="sr-only">{weekdayLabel.format(utcDate(day))}</small>}
          </button>
        ))}
      </div>
      <div className={styles.navigation} data-calendar-navigation="">
        <strong>{monthLabel.format(utcDate(caption))}</strong>
        <button
          type="button"
          aria-label="Earlier months"
          disabled={!previous}
          onClick={() => openRange(previous)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Later months"
          disabled={!next}
          onClick={() => openRange(next)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div
        ref={scroll}
        onScroll={(event) => {
          const month = firstVisibleMonth(event.currentTarget);
          if (caption !== month) setCaption(month);
        }}
        data-calendar-scroll=""
        className={styles.scroll}
        role="region"
        aria-label={kind === 'deadline' ? 'Choose due date' : 'Choose scheduled date'}
      >
        <div className={styles.weekdays} data-calendar-weekdays="" aria-hidden="true">
          {weekdays.map((day) => (
            <span key={day}>{day.slice(0, 2)}</span>
          ))}
        </div>
        {months.map(({ month, weeks }, index) => (
          <section
            key={month}
            className={styles.month}
            aria-label={monthLabel.format(utcDate(month))}
          >
            {index > 0 && <h3>{monthLabel.format(utcDate(month))}</h3>}
            <div className={styles.days} data-calendar-month={month}>
              {weeks.flat().map((day, cell) =>
                day ? (
                  <button
                    key={day}
                    type="button"
                    className={styles.day}
                    data-calendar-day={day}
                    data-calendar-task-count={counts.get(day) || 0}
                    aria-label={dateLabel.format(utcDate(day))}
                    aria-description={
                      counts.get(day) ? taskCountLabel(counts.get(day), kind) : undefined
                    }
                    aria-pressed={selected === day}
                    aria-current={day === shortcuts.today ? 'date' : undefined}
                    ref={day === tabDay ? anchor : undefined}
                    tabIndex={day === tabDay ? 0 : -1}
                    onKeyDown={(event) => move(event, day)}
                    onClick={() => {
                      setCursor(null);
                      onSelect(day);
                    }}
                  >
                    <span className={styles.circle} data-calendar-circle="">
                      <span className={styles.dayNumber}>{Number(day.slice(-2))}</span>
                      {counts.get(day) > 0 && (
                        <span className={styles.dot} data-calendar-dot="" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                ) : (
                  <span key={'blank-' + cell} aria-hidden="true" />
                ),
              )}
            </div>
          </section>
        ))}
      </div>
      {selected && (
        <div className={styles.summary} data-calendar-summary="" aria-live="polite">
          <span>{dateLabel.format(utcDate(selected))}</span>
          {counts.get(selected) > 0 && <small>{taskCountLabel(counts.get(selected), kind)}</small>}
        </div>
      )}
    </div>
  );
}
