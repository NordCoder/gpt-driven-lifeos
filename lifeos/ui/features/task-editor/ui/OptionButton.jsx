import React from 'react';

export function OptionButton({
  id,
  label,
  value,
  icon: Icon,
  activeOption,
  setActiveOption,
  children,
}) {
  const open = activeOption === id;
  return (
    <div className="quick-add-option">
      <button
        type="button"
        className={'quick-add-tool' + (open ? ' is-open' : '') + (value ? ' has-value' : '')}
        aria-label={label}
        title={value ? `${label}: ${value}` : label}
        aria-expanded={open}
        aria-controls={`quick-add-${id}-popover`}
        onClick={() => setActiveOption(open ? null : id)}
      >
        <Icon size={17} aria-hidden="true" />
        {value && <span className="quick-add-tool-value">{value}</span>}
      </button>
      {open && (
        <div
          id={`quick-add-${id}-popover`}
          className={`quick-add-popover quick-add-popover-${id}`}
          role="group"
          aria-label={label}
        >
          {children}
        </div>
      )}
    </div>
  );
}
