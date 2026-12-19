// Shared data contract: no arbitrary CSS, SVG or dynamic component lookup.
export const APPEARANCE_ICON_GROUPS = Object.freeze({
  essentials: Object.freeze([
    'hash', 'folder', 'layers', 'target',
    'star', 'heart', 'bookmark', 'flag',
    'pin', 'sparkles', 'zap', 'infinity',
  ]),
  work: Object.freeze([
    'briefcase', 'calendar', 'list-checks', 'clipboard-list',
    'kanban', 'building-2', 'presentation', 'chart-no-axes-combined',
    'network', 'mail', 'message-circle', 'users-round',
  ]),
  technology: Object.freeze([
    'code', 'terminal', 'database', 'server',
    'monitor', 'settings', 'shield', 'cpu',
    'binary', 'bot', 'smartphone', 'cloud',
  ]),
  learning: Object.freeze([
    'book-open', 'graduation-cap', 'flask-conical', 'lightbulb',
    'brain', 'atom', 'telescope', 'microscope',
    'languages', 'notebook-pen', 'calculator', 'library-big',
  ]),
  finance: Object.freeze([
    'wallet', 'landmark', 'banknote', 'coins',
    'credit-card', 'piggy-bank', 'chart-pie', 'receipt-text',
    'shopping-cart', 'package', 'gift', 'badge-percent',
  ]),
  home: Object.freeze([
    'house', 'coffee', 'armchair', 'lamp',
    'sofa', 'washing-machine', 'paint-roller', 'hammer',
    'cooking-pot', 'utensils', 'bed-double', 'key-round',
  ]),
  health: Object.freeze([
    'dumbbell', 'heart-pulse', 'activity', 'apple',
    'stethoscope', 'pill', 'bike', 'footprints',
    'timer', 'moon', 'droplet', 'flower-2',
  ]),
  creativity: Object.freeze([
    'music', 'pen-tool', 'camera', 'gamepad-2',
    'palette', 'headphones', 'clapperboard', 'guitar',
    'mic', 'paintbrush', 'origami', 'pencil-ruler',
  ]),
  travel: Object.freeze([
    'plane', 'globe', 'rocket', 'compass',
    'map', 'car', 'train-front', 'ship',
    'bus', 'luggage', 'map-pin', 'backpack',
  ]),
  outdoors: Object.freeze([
    'sun', 'wind', 'snowflake', 'flame',
    'mountain', 'tent', 'trees', 'tree-palm',
    'sprout', 'waves', 'leaf', 'rainbow',
  ]),
  life: Object.freeze([
    'dog', 'cat', 'bird', 'fish',
    'baby', 'contact', 'hand-heart', 'gem',
    'cake', 'party-popper', 'wine', 'pizza',
  ]),
  hobbies: Object.freeze([
    'chess-knight', 'trophy', 'medal', 'volleyball',
    'ticket', 'puzzle', 'dices', 'drama',
    'popcorn', 'radio', 'drum', 'sword',
  ]),
});
export const APPEARANCE_ICONS = Object.freeze(Object.values(APPEARANCE_ICON_GROUPS).flat());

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
