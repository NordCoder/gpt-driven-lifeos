import React from 'react';
import { Ellipsis } from 'lucide-react';
import { Spinner } from './Spinner.jsx';

// Native command pickers are intended for mobile operating systems, not a
// resized desktop browser where select arrow keys can immediately run actions.
export function usesNativeActionMenu() {
  if (typeof window === 'undefined') return false;
  const agent = window.navigator;
  return (
    /iPhone|iPad|iPod|Android/i.test(agent.userAgent) ||
    (agent.platform === 'MacIntel' && agent.maxTouchPoints > 1)
  );
}

function optionsFor(actions, path = [], disabled = false) {
  return actions.flatMap((action) => {
    const next = [...path, action.label];
    const unavailable = disabled || action.disabled;
    if (action.children) return optionsFor(action.children, next, unavailable);
    return [
      {
        action,
        value: JSON.stringify(next),
        label: next.length > 2 ? next.slice(1).join(' / ') : action.label,
        disabled: unavailable,
      },
    ];
  });
}

export function NativeActionMenu({
  label,
  actions,
  disabled = false,
  busy = false,
  className = '',
  triggerIcon = <Ellipsis size={18} aria-hidden="true" />,
}) {
  const entries = [];
  for (const action of actions) {
    const group = action.nativeGroup || (action.children ? action.label : undefined);
    const options = optionsFor([action]);
    if (group && entries.at(-1)?.group === group) entries.at(-1).options.push(...options);
    else entries.push({ group, options });
  }
  const options = entries.flatMap((entry) => entry.options);
  const selected = options.find(({ action }) => action.selected)?.value || '';
  const renderOption = (option) => (
    <option key={option.value} value={option.value} disabled={option.disabled}>
      {option.label}
    </option>
  );
  return (
    <div className={['action-menu native-action-menu', className].filter(Boolean).join(' ')}>
      {busy ? <Spinner /> : triggerIcon}
      <select
        aria-label={label}
        title={label}
        aria-busy={busy || undefined}
        disabled={disabled}
        value={selected}
        onChange={(event) => {
          const invoker = event.currentTarget;
          const option = options.find(({ value }) => value === invoker.value);
          // A command must be selectable again, including repeated refreshes.
          invoker.value = selected;
          if (!option || disabled || option.disabled) return;
          invoker.focus({ preventScroll: true });
          option.action.onSelect?.(invoker);
        }}
      >
        {!selected && (
          <option value="" disabled hidden>
            Choose action
          </option>
        )}
        {entries.map(({ group, options }) =>
          group ? (
            <optgroup key={options[0]?.value || group} label={group}>
              {options.map(renderOption)}
            </optgroup>
          ) : (
            options.map(renderOption)
          ),
        )}
      </select>
    </div>
  );
}
