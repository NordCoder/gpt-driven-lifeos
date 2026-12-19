import React, { createContext, useContext, useLayoutEffect, useState } from 'react';

const key = 'lifeos.appearance';
const StyleContext = createContext(null);

function initialStyle() {
  try {
    return localStorage.getItem(key) !== 'classic';
  } catch {
    return true;
  }
}

export function useWorkspaceStyle() {
  const [enabled, setEnabled] = useState(initialStyle);
  useLayoutEffect(() => {
    const name = enabled ? 'burgundy' : 'classic';
    // Portal menus, dialogs and the main workspace must use the same palette.
    document.documentElement.dataset.appearance = name;
    try {
      localStorage.setItem(key, name);
    } catch {
      // The preference still works for the current tab.
    }
    return () => {
      delete document.documentElement.dataset.appearance;
    };
  }, [enabled]);
  return { enabled, toggle: () => setEnabled((value) => !value) };
}

export const StyleProvider = StyleContext.Provider;

export function StyleSwitch() {
  const style = useContext(StyleContext);
  if (!style) return null;
  return (
    <button
      type="button"
      className="workspace-style-switch"
      role="switch"
      aria-checked={style.enabled}
      onClick={style.toggle}
    >
      <span aria-hidden="true" />
      Burgundy
    </button>
  );
}
