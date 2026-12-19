import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { APPEARANCE_COLORS, APPEARANCE_ICONS } from '../../../domain/appearance.mjs';
import { RecordAppearance, appearanceColor } from '../../shared/ui/RecordAppearance.jsx';
import { appearanceLabel, iconGroups } from '../../shared/ui/record-icons.mjs';
import styles from './AppearancePicker.module.css';

// Categories may end in a partial row. Follow the actual grid after rotation.
function moveFocus(event) {
  const { key, currentTarget, target } = event;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
  const items = [...currentTarget.querySelectorAll('button')];
  const index = items.indexOf(target);
  if (index < 0) return;
  event.preventDefault();
  let next;
  if (key === 'Home') next = items[0];
  else if (key === 'End') next = items.at(-1);
  else if (key === 'ArrowLeft') next = items[index - 1];
  else if (key === 'ArrowRight') next = items[index + 1];
  else {
    const others = key === 'ArrowDown' ? items.slice(index + 1) : items.slice(0, index).reverse();
    const row = others.find((button) => button.offsetTop !== target.offsetTop);
    if (row) {
      const distance = (button) => Math.abs(button.offsetLeft - target.offsetLeft);
      next = others
        .filter((button) => button.offsetTop === row.offsetTop)
        .reduce((best, button) => (distance(button) < distance(best) ? button : best));
    }
  }
  next?.focus();
}

// Arrows explore choices without selecting them. Tab leaves the group in
// one step and returns to the saved choice on the next visit.
function useChoiceNavigation(selected) {
  const [focused, setFocused] = useState(null);
  return {
    active: focused ?? selected,
    handlers: {
      onKeyDown: moveFocus,
      onFocus: (event) => setFocused(event.target.value),
      onBlur: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
      },
    },
  };
}

function IconChoices({ icon, color, onChange }) {
  const [query, setQuery] = useState('');
  const input = useRef(null);
  const grid = useRef(null);
  const groups = iconGroups(query);
  const navigation = useChoiceNavigation(
    groups.some((group) => group.icons.some((entry) => entry.icon === icon))
      ? icon
      : groups[0]?.icons[0].icon,
  );
  useLayoutEffect(() => {
    const box = grid.current;
    const revealSelection = () => {
      const focused = box.querySelector('button:focus');
      const current = focused || box.querySelector('[aria-pressed="true"]');
      if ((!focused && query) || !current) {
        box.scrollTop = 0;
        return;
      }
      box.scrollTop = Math.max(
        current.parentElement.offsetTop,
        current.offsetTop + current.offsetHeight - box.clientHeight,
      );
    };
    revealSelection();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(revealSelection);
    observer.observe(box);
    return () => observer.disconnect();
  }, [query]);

  return (
    <>
      <div className={styles.search}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={input}
          type="text"
          aria-label="Search icons"
          placeholder="Search icons"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              event.stopPropagation();
              setQuery('');
            } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
              event.preventDefault();
              const first = grid.current.querySelector('button');
              if (!first) return;
              if (event.key === 'Enter') first.click();
              first.focus();
            }
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear icon search"
            onClick={() => {
              setQuery('');
              input.current.focus();
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        ref={grid}
        role="group"
        aria-label="Project or area icon"
        className={styles.icons}
        {...navigation.handlers}
      >
        {groups.map((group) => (
          <div className={styles.categoryGrid} key={group.label}>
            <span className={styles.category}>{group.label}</span>
            {group.icons.map(({ icon: value, label }) => (
              <button
                type="button"
                key={value}
                aria-label={label}
                aria-pressed={icon === value}
                title={label}
                value={value}
                tabIndex={navigation.active === value ? 0 : -1}
                onClick={() => onChange({ icon: value })}
              >
                <RecordAppearance appearance={{ icon: value, color }} size={24} />
              </button>
            ))}
          </div>
        ))}
        {!groups.length && (
          <span className={styles.empty} role="status">
            No matching icons
          </span>
        )}
      </div>
    </>
  );
}

export function AppearancePicker({ kind, data, onChange, nameField }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef(null);
  const color = APPEARANCE_COLORS.includes(data.color) ? data.color : 'neutral';
  const icon = APPEARANCE_ICONS.includes(data.icon) ? data.icon : null;
  const colors = useChoiceNavigation(color);
  const fallback = kind === 'Area' ? 'areas' : 'projects';
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <div
      style={{ '--appearance-tone': appearanceColor(color) }}
      className={'appearance-picker' + (nameField ? ' appearance-picker-compact' : '')}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="appearance-name-row">
        {nameField}
        <button
          type="button"
          className="appearance-trigger"
          ref={trigger}
          aria-label="Choose icon and color"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          <RecordAppearance record={{ kind, data }} fallback={fallback} size={26} />
          {!nameField && <span>Appearance</span>}
          {!nameField && <ChevronDown size={16} aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <div className={'appearance-panel ' + styles.panel} id={id}>
          <div className={styles.colors} role="group" aria-label="Icon color" {...colors.handlers}>
            {APPEARANCE_COLORS.map((value) => (
              <button
                type="button"
                key={value}
                aria-label={appearanceLabel(value)}
                aria-pressed={color === value}
                title={appearanceLabel(value)}
                value={value}
                tabIndex={colors.active === value ? 0 : -1}
                onClick={() => onChange({ color: value })}
              >
                <span className={styles.swatch} style={{ backgroundColor: appearanceColor(value) }}>
                  {color === value && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}
                </span>
              </button>
            ))}
          </div>
          <IconChoices icon={icon} color={color} onChange={onChange} />
          <div className={styles.actions}>
            <button
              type="button"
              className="ghost-button"
              disabled={!data.icon && !data.color}
              onClick={() => onChange({ icon: null, color: null })}
            >
              Reset appearance
            </button>
            <button type="button" className="ghost-button" onClick={close}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
