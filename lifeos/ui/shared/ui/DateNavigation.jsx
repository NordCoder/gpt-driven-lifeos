import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function DateNavigation({ unit, onPrevious, onCurrent, onNext, currentLabel }) {
  return (
    <nav className="planning-navigation" aria-label={`${unit} navigation`}>
      <button
        type="button"
        className="ghost-button"
        aria-label={`Previous ${unit}`}
        title={`Previous ${unit}`}
        onClick={onPrevious}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button type="button" className="cancel" onClick={onCurrent}>
        {currentLabel}
      </button>
      <button
        type="button"
        className="ghost-button"
        aria-label={`Next ${unit}`}
        title={`Next ${unit}`}
        onClick={onNext}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}
