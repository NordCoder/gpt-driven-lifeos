import { useEffect, useMemo, useRef, useState } from 'react';
import { calendarBounds } from '../../config.mjs';
import { weekDates } from './week-dates.mjs';

export function useWeekNavigation(active = true) {
  const [poolOpen, setPoolOpen] = useState(false);
  const poolTrigger = useRef(null);
  const [offset, setOffset] = useState(0);
  const { today, weekStart } = calendarBounds();
  const [previousDates, dates, nextDates] = useMemo(
    () => [-1, 0, 1].map((delta) => weekDates(offset + delta, { today, weekStart })),
    [offset, today, weekStart],
  );

  useEffect(() => {
    if (!active) {
      setOffset(0);
      setPoolOpen(false);
      poolTrigger.current = null;
    }
  }, [active]);

  return {
    dates,
    poolOpen,
    poolTrigger,
    togglePool: (trigger) => {
      poolTrigger.current = trigger;
      setPoolOpen((open) => !open);
    },
    closePool: () => setPoolOpen(false),
    previousDates,
    nextDates,
    today,
    offset,
    onPrevious: () => setOffset((value) => value - 1),
    onNext: () => setOffset((value) => value + 1),
    onCurrent: () => setOffset(0),
  };
}
