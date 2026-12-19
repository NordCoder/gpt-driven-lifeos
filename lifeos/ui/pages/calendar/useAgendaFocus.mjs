import { useRef } from 'react';
import { focusWithInset } from '../../shared/ui/focusWithInset.mjs';

export function useAgendaFocus(selectDay) {
  const panel = useRef(null);
  const source = useRef(null);

  function showAgenda(day, trigger, firstHidden) {
    const agenda = panel.current;
    const previous = document.activeElement;
    selectDay(day);
    // The day can already be selected, so waiting for a date change alone
    // wouldn't reveal anything. Never take focus back from another control.
    requestAnimationFrame(() => {
      if (!agenda?.isConnected || agenda.dataset.day !== day) return;
      if (document.activeElement !== previous && document.activeElement !== document.body) return;
      const hidden = Array.from(agenda.querySelectorAll('.calendar-entry')).slice(firstHidden);
      const target = hidden.find((button) => !button.disabled) ?? agenda.querySelector('h3');
      source.current = trigger;
      target.focus({ preventScroll: true });

      const top = parseFloat(getComputedStyle(agenda).scrollMarginTop);
      if (
        agenda.getBoundingClientRect().top < top ||
        target.getBoundingClientRect().bottom > window.innerHeight
      ) {
        const smooth = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
        agenda.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' });
      }
    });
  }

  return {
    showAgenda,
    agendaProps: {
      ref: panel,
      onBlur(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) source.current = null;
      },
      onKeyDown(event) {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          !source.current?.isConnected ||
          event.target.closest('form') ||
          !event.currentTarget.contains(event.target)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        focusWithInset(source.current);
      },
    },
  };
}
