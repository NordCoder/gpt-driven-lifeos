import React from 'react';
import { APPEARANCE_COLORS, recordAppearance } from '../../../domain/appearance.mjs';
import { Icon } from './Icon.jsx';
import { appearanceGlyph } from './record-icons.mjs';
import styles from './RecordAppearance.module.css';

export function appearanceColor(color) {
  return color === 'red'
    ? 'var(--color-date-overdue)'
    : 'var(--color-label-' + (APPEARANCE_COLORS.includes(color) ? color : 'neutral') + ')';
}

export function RecordAppearance({
  record,
  appearance = recordAppearance(record),
  fallback,
  size = 21,
}) {
  const Glyph = appearance && appearanceGlyph(appearance.icon);
  if (!Glyph) return fallback ? <Icon name={fallback} /> : null;
  const color = APPEARANCE_COLORS.includes(appearance.color) ? appearance.color : 'neutral';
  return (
    <span
      className={'icon record-appearance ' + styles.glyph}
      data-icon={appearance.icon}
      data-color={color}
      style={{ color: appearanceColor(color), width: size, height: size }}
      aria-hidden="true"
    >
      <Glyph size={size} strokeWidth={size < 16 ? 2.2 : 1.9} />
    </span>
  );
}
