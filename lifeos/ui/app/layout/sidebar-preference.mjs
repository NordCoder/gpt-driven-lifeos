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
