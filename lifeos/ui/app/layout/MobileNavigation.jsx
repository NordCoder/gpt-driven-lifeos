import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { mobileNavigation } from '../navigation.mjs';

export function MobileNavigation({ active, onNavigate, onAdd }) {
  return (
    <nav className="mobile-nav" aria-label="Primary navigation">
      {mobileNavigation.map(([id, label, icon]) => (
        <button
          key={id}
          className={active === id ? 'active' : ''}
          aria-current={active === id ? 'page' : undefined}
          onClick={() => onNavigate(id)}
        >
          <Icon name={icon} />
          <small>{label}</small>
        </button>
      ))}
      <button className="mobile-add" aria-label="Add record" onClick={onAdd}>
        <Icon name="plus" />
      </button>
    </nav>
  );
}
