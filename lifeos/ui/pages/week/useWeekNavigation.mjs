import { useEffect, useMemo, useState } from 'react';
import { calendarBounds } from '../../config.mjs';
import { weekDates } from './week-dates.mjs';

export function useWeekNavigation(active = true) {
  const [offset, setOffset] = useState(0);
  const { today, weekStart } = calendarBounds();
  const [previousDates, dates, nextDates] = useMemo(
    () => [-1, 0, 1].map((delta) => weekDates(offset + delta, { today, weekStart })),
    [offset, today, weekStart],
  );

  useEffect(() => {
    if (!active) setOffset(0);
  }, [active]);

  return {
    dates,
    previousDates,
    nextDates,
    today,
    offset,
    onPrevious: () => setOffset((value) => value - 1),
    onNext: () => setOffset((value) => value + 1),
    onCurrent: () => setOffset(0),
  };
}
