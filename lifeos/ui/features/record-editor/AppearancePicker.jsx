import React, { useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { APPEARANCE_COLORS, APPEARANCE_ICONS } from '../../../domain/appearance.mjs';
import { RecordAppearance, appearanceColor } from '../../shared/ui/RecordAppearance.jsx';

const labelFor = (value) =>
  value.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());

export function AppearancePicker({ kind, data, onChange, nameField }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef(null);
  const color = APPEARANCE_COLORS.includes(data.color) ? data.color : 'neutral';
  const icon = APPEARANCE_ICONS.includes(data.icon) ? data.icon : null;
  const record = { kind, data };
  const fallback = kind === 'Area' ? 'areas' : 'projects';
  return (
    <div className={'appearance-picker' + (nameField ? ' appearance-picker-compact' : '')}>
      <div className="appearance-name-row">
        {nameField}
        <button
          type="button"
          className="appearance-trigger"
          ref={trigger}
          aria-label="Choose icon and color"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <RecordAppearance record={record} fallback={fallback} />
          {!nameField && <span>Appearance</span>}
          {!nameField && <ChevronDown size={16} aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <div className="appearance-panel" id={id}>
          <div className="appearance-label">Color</div>
          <div className="appearance-colors" role="group" aria-label="Icon color">
            {APPEARANCE_COLORS.map((value) => (
              <button
                type="button"
                key={value}
                aria-label={labelFor(value)}
                aria-pressed={color === value}
                title={labelFor(value)}
                onClick={() => onChange({ color: value })}
              >
                <span
                  className="appearance-swatch"
                  style={{ backgroundColor: appearanceColor(value) }}
                >
                  {color === value && <Check size={16} aria-hidden="true" />}
                </span>
              </button>
            ))}
          </div>
          <div className="appearance-label">Icon</div>
          <div className="appearance-icons" role="group" aria-label="Project or area icon">
            {APPEARANCE_ICONS.map((value) => (
              <button
                type="button"
                key={value}
                aria-label={labelFor(value)}
                aria-pressed={icon === value}
                title={labelFor(value)}
                onClick={() => onChange({ icon: value })}
              >
                <RecordAppearance
                  appearance={{ icon: value, color: icon === value ? color : 'neutral' }}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="appearance-reset"
            disabled={!data.icon && !data.color}
            onClick={() => onChange({ icon: null, color: null })}
          >
            Reset appearance
          </button>
          {nameField && (
            <button
              type="button"
              className="appearance-reset"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              Done
            </button>
          )}
        </div>
      )}
    </div>
  );
}
