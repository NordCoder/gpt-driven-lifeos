import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { weekRangeParts } from '../../shared/lib/planning-dates.mjs';

export function WeekNavigation({ navigation }) {
  const { dates, onPrevious, onNext, onCurrent } = navigation;
  const [start, separator, end] = weekRangeParts(dates[0].date, dates[6].date);
  return (
    <nav className="week-header-navigation" aria-label="week navigation">
      <button
        type="button"
        className="week-header-arrow"
        aria-label="Previous week"
        title="Previous week"
        onClick={onPrevious}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="week-header-range"
        aria-description="Return to this week"
        title="Return to this week"
        onClick={onCurrent}
      >
        <span data-week-range="" aria-live="polite">
          <span>{start}</span>
          {separator}
          {end && <span>{end}</span>}
        </span>
      </button>
      <button
        type="button"
        className="week-header-arrow"
        aria-label="Next week"
        title="Next week"
        onClick={onNext}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </nav>
  );
}
