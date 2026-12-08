const KEY = 'lifeos.sidebar.collapsed';

// Store a presentation preference only, never workspace records or credentials.
export function readSidebarPreference() {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSidebarPreference(collapsed) {
  try {
    localStorage.setItem(KEY, String(collapsed));
  } catch {
    // Private mode and restricted storage must not prevent navigation.
  }
}

const EXPANDED_KEY = 'lifeos.sidebar.expanded-areas';
const GROUP_KEY = 'lifeos.sidebar.group';

export function readExpandedAreas() {
  try {
    const value = JSON.parse(localStorage.getItem(EXPANDED_KEY) || '{}');
    return Object.fromEntries(
      Object.entries(value || {})
        .filter(([id, open]) => /^los_[a-f0-9]{32}$/.test(id) && typeof open === 'boolean')
        .slice(0, 250),
    );
  } catch {
    return {};
  }
}

export function writeExpandedAreas(expanded) {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify(expanded));
  } catch {
    // Navigation preferences are optional.
  }
}

export function readSidebarGroup() {
  try {
    const value = localStorage.getItem(GROUP_KEY);
    return ['areas', 'projects', 'goals'].includes(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeSidebarGroup(group) {
  try {
    localStorage.setItem(GROUP_KEY, group || '');
  } catch {
    // Navigation preferences are optional.
  }
}
