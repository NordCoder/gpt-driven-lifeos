import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { ChevronRight, Palette } from 'lucide-react';
import { PopoverActionMenu } from '../../shared/ui/ActionMenu.jsx';
import styles from './AccentPicker.module.css';

const preference = 'lifeos.accent';
const colors = [
  'Burgundy',
  'Tomato',
  'Amber',
  'Jade',
  'Teal',
  'Blue',
  'Violet',
  'Pink',
  'Graphite',
];
const AccentContext = createContext(null);

function resolveAccent(value) {
  return colors.find((color) => color.toLowerCase() === value) ?? colors[0];
}

function initialAccent() {
  try {
    return resolveAccent(localStorage.getItem(preference));
  } catch {
    return colors[0];
  }
}

export function AccentProvider({ children }) {
  const [color, setColor] = useState(initialAccent);

  useLayoutEffect(() => {
    // Menus and editor dialogs can live outside the app in a portal.
    document.documentElement.dataset.accent = color.toLowerCase();
    return () => {
      delete document.documentElement.dataset.accent;
    };
  }, [color]);

  useLayoutEffect(() => {
    const sync = (event) => {
      if (event.key === preference || event.key === null) setColor(resolveAccent(event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function choose(next) {
    setColor(next);
    try {
      localStorage.setItem(preference, next.toLowerCase());
    } catch {
      // Private browsing may limit the choice to this tab.
    }
  }

  return <AccentContext.Provider value={{ color, choose }}>{children}</AccentContext.Provider>;
}

function Swatch({ color }) {
  return <span aria-hidden="true" className={styles.swatch} data-accent={color.toLowerCase()} />;
}

export function AccentPicker() {
  const accent = useContext(AccentContext);
  if (!accent) return null;
  const { color, choose } = accent;
  return (
    <div className={styles.picker}>
      <PopoverActionMenu
        label="Accent color"
        variant="system"
        triggerContent={
          <>
            <Palette size={19} aria-hidden="true" />
            <span className={styles.label}>Accent color</span>
            <Swatch color={color} />
            <ChevronRight size={15} aria-hidden="true" />
          </>
        }
        actions={colors.map((option) => ({
          label: option,
          icon: () => <Swatch color={option} />,
          selected: option === color,
          onSelect: () => choose(option),
        }))}
      />
    </div>
  );
}
