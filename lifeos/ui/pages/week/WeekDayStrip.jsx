import React, { useLayoutEffect, useRef, useState } from 'react';
import { describeWeekDay, weekday } from './week-dates.mjs';
import { scrollWeekDay, weekDayInset } from './week-gestures.mjs';

function useAgendaDay(strip, dates) {
  const [current, setCurrent] = useState(null);
  const jumpTarget = useRef(null);
  const previousWeek = useRef(dates[0].key);

  useLayoutEffect(() => {
    const node = strip.current;
    const week = node.closest('.week-view');
    const header = node.closest('main')?.querySelector('.week-header');
    const days = dates.map(({ key }) => document.getElementById('week-day-' + key));
    let starts = [];
    function followScroll() {
      if (!starts.length) return;
      const y = window.scrollY;
      // Near the end of a short agenda several days share one scroll position.
      // Keep the explicit selection until the user actually scrolls.
      if (jumpTarget.current !== null && Math.abs(y - jumpTarget.current) < 1) return;
      jumpTarget.current = null;
      const last = starts.findLastIndex((start) => start <= y + 1);
      setCurrent(dates[last]?.key ?? null);
    }
    function measure() {
      // A sheet temporarily locks scrolling and unpins the toolbar. Its height
      // is stable even when its bottom moves out of the viewport.
      const top = header?.getBoundingClientRect().height ?? 0;
      const height = node.getBoundingClientRect().height;
      const inset = weekDayInset(top, height);
      const origin = window.scrollY - inset;
      // Coordinates are stable between resizes. Only read scrollY while panning.
      starts = height ? days.map((day) => day.getBoundingClientRect().top + origin) : [];
      week.style.setProperty('--week-header-height', top + 'px');
      week.style.setProperty('--week-day-inset', inset + 'px');
      followScroll();
    }
    if (previousWeek.current !== dates[0].key) {
      previousWeek.current = dates[0].key;
      jumpTarget.current = null;
      // A horizontal change keeps the large title where it was. Only reset
      // the agenda when the first day has already scrolled behind the strip.
      if (node.offsetHeight && week.getBoundingClientRect().top < node.getBoundingClientRect().top)
        week.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [header, node, ...days]) if (element) observer?.observe(element);
    measure();
    window.addEventListener('scroll', followScroll, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', followScroll);
    };
  }, [dates, strip]);

  function jump(key) {
    scrollWeekDay(key);
    jumpTarget.current = window.scrollY;
    setCurrent(key);
  }

  return { current, jump };
}

export function WeekDayStrip({ dates, grouped, neighbors, previewing, swipeHandlers }) {
  const strip = useRef(null);
  const { current, jump } = useAgendaDay(strip, dates);
  const today = dates[0].today;
  const dateCell = (date, tasks) => (
    <>
      <small>{weekday.format(date.date).slice(0, 2)}</small>
      <b>{date.date.getDate()}</b>
      <span
        className="week-day-jump-dot"
        data-has-tasks={tasks.length > 0 ? 'true' : 'false'}
        aria-hidden="true"
      />
    </>
  );

  return (
    <nav
      ref={strip}
      className="week-day-jump week-slide-viewport"
      aria-label="Jump to day"
      {...swipeHandlers}
    >
      <div className="week-strip-current week-slide-current">
        {dates.map((date) => (
          <button
            key={date.key}
            type="button"
            aria-current={date.key === today ? 'date' : undefined}
            aria-description={'Jump to ' + describeWeekDay(date.date, grouped.get(date.key).length)}
            aria-pressed={date.key === (current ?? today)}
            aria-controls={'week-day-' + date.key}
            onClick={() => jump(date.key)}
          >
            {dateCell(date, grouped.get(date.key))}
          </button>
        ))}
      </div>
      {previewing &&
        neighbors.map(({ side, days, grouped: rows }) => (
          <div
            key={side}
            className={'week-strip-preview week-slide-preview is-' + side}
            aria-hidden="true"
            inert
          >
            {days.map((date) => (
              <div
                key={date.key}
                className="week-strip-preview-cell"
                data-day={date.key}
                data-today={date.key === today || undefined}
                data-selected={date.key === (current ? days[0].key : today) || undefined}
              >
                {dateCell(date, rows.get(date.key))}
              </div>
            ))}
          </div>
        ))}
    </nav>
  );
}
