import React from 'react';
import {
  Hash,
  Folder,
  Code,
  BookOpen,
  GraduationCap,
  Briefcase,
  Wallet,
  House,
  Dumbbell,
  Heart,
  Target,
  Globe,
  Terminal,
  Database,
  Server,
  Layers,
  Coffee,
  Music,
  Plane,
  ShoppingCart,
  Lightbulb,
  Monitor,
  Calendar,
  Settings,
  Rocket,
  FlaskConical,
  PenTool,
  Camera,
  Gamepad2,
  Shield,
} from 'lucide-react';
import { APPEARANCE_COLORS, recordAppearance } from '../../../domain/appearance.mjs';
import { Icon } from './Icon.jsx';

const glyphs = {
  hash: Hash,
  folder: Folder,
  code: Code,
  'book-open': BookOpen,
  'graduation-cap': GraduationCap,
  briefcase: Briefcase,
  wallet: Wallet,
  house: House,
  dumbbell: Dumbbell,
  heart: Heart,
  target: Target,
  globe: Globe,
  terminal: Terminal,
  database: Database,
  server: Server,
  layers: Layers,
  coffee: Coffee,
  music: Music,
  plane: Plane,
  'shopping-cart': ShoppingCart,
  lightbulb: Lightbulb,
  monitor: Monitor,
  calendar: Calendar,
  settings: Settings,
  rocket: Rocket,
  'flask-conical': FlaskConical,
  'pen-tool': PenTool,
  camera: Camera,
  'gamepad-2': Gamepad2,
  shield: Shield,
};

export function appearanceColor(color) {
  return color === 'red'
    ? 'var(--color-date-overdue)'
    : 'var(--color-label-' + (APPEARANCE_COLORS.includes(color) ? color : 'neutral') + ')';
}

export function RecordAppearance({
  record,
  appearance = recordAppearance(record),
  fallback,
  size = 18,
}) {
  if (!appearance || !Object.hasOwn(glyphs, appearance.icon))
    return fallback ? <Icon name={fallback} /> : null;
  const Glyph = glyphs[appearance.icon];
  const color = APPEARANCE_COLORS.includes(appearance.color) ? appearance.color : 'neutral';
  return (
    <span
      className="icon record-appearance"
      data-icon={appearance.icon}
      data-color={color}
      style={{ color: appearanceColor(color) }}
      aria-hidden="true"
    >
      <Glyph size={size} strokeWidth={1.7} />
    </span>
  );
}
