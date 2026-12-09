import React from 'react';

// Visual-only ring when the enclosing control already exposes its name/busy state.
export function Spinner({ size = 'sm', label, className = '' }) {
  return (
    <span
      className={['ui-spinner', 'ui-spinner-' + size, className].filter(Boolean).join(' ')}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

// Preserve the button's dimensions and accessible action name while it runs.
export function BusyContent({ busy, children }) {
  return (
    <span className={'ui-busy-content' + (busy ? ' is-busy' : '')}>
      <span className="ui-busy-label">{children}</span>
      {busy && <Spinner className="ui-busy-ring" />}
    </span>
  );
}
