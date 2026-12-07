import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { getRouteTitle } from '../navigation.mjs';

export function Header({ active, onAdd, query, onQueryChange }) {
  return (
    <header className="header">
      <div><h1>{getRouteTitle(active)}</h1></div>
      <div className="header-actions">
        <a className="add" href="/admin" aria-label="Telegram settings" title="Telegram settings">
          <Icon name="integrations" />
        </a>
        <label className="search">
          <Icon name="search" />
          <input
            aria-label="Search workspace"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search workspace"
          />
        </label>
        <button className="add" aria-label="Add record" onClick={onAdd}>
          <Icon name="plus" />
        </button>
      </div>
    </header>
  );
}
