import React, { useEffect, useRef, useState } from 'react';

// Keep content mounted through the exit, but immediately remove it from focus
// and accessibility navigation. Release clipping after the opening transition.
export function AnimatedDisclosure({ open, children, className = '', id }) {
  const panel = useRef(null);
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (open === settled) return;
    if (!open) {
      setSettled(false);
      return;
    }
    // An initially open list, reduced motion or a hidden ancestor has no height transition.
    // Wait for the browser's actual track instead of guessing its duration.
    const transition = panel.current
      ?.getAnimations?.()
      .find((animation) => animation.transitionProperty === 'grid-template-rows');
    if (!transition) {
      setSettled(true);
      return;
    }
    let current = true;
    const finish = () => {
      if (current) setSettled(true);
    };
    transition.finished.then(finish, finish);
    return () => {
      current = false;
    };
  }, [open, settled]);
  return (
    <div
      ref={panel}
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
