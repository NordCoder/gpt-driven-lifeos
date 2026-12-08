import React, { useEffect, useState } from 'react';

// Keep content mounted through the exit, but immediately remove it from focus
// and accessibility navigation. Release clipping after the opening transition.
export function AnimatedDisclosure({ open, children, className = '', id }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setSettled(true);
      return;
    }
    const timer = setTimeout(() => setSettled(true), 180);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <div
      id={id}
      className={
        'animated-disclosure ' +
        className +
        (open ? ' is-open' : '') +
        (open && settled ? ' is-settled' : '')
      }
      inert={!open}
      aria-hidden={open ? undefined : true}
    >
      <div className="animated-disclosure-inner">{children}</div>
    </div>
  );
}
