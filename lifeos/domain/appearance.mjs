// Shared data contract: no arbitrary CSS, SVG or dynamic component lookup.
export const APPEARANCE_ICONS = Object.freeze([
  'hash', 'folder', 'code', 'book-open', 'graduation-cap', 'briefcase',
  'wallet', 'house', 'dumbbell', 'heart', 'target', 'globe',
  'terminal', 'database', 'server', 'layers', 'coffee', 'music',
  'plane', 'shopping-cart', 'lightbulb', 'monitor', 'calendar', 'settings',
  'rocket', 'flask-conical', 'pen-tool', 'camera', 'gamepad-2', 'shield',
]);

export const APPEARANCE_COLORS = Object.freeze([
  'neutral', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink',
]);

export const supportsAppearance = (kind) => kind === 'Project' || kind === 'Area';

export function recordAppearance(record) {
  if (!supportsAppearance(record?.kind)) return null;
  const { icon, color } = record.data || {};
  const chosenIcon = APPEARANCE_ICONS.includes(icon) ? icon : null;
  const chosenColor = APPEARANCE_COLORS.includes(color) ? color : null;
  return chosenIcon || chosenColor
    ? { icon: chosenIcon || (record.kind === 'Area' ? 'layers' : 'folder'), color: chosenColor || 'neutral' }
    : null;
}
