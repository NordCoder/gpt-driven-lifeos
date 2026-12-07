import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { ButtonLink, IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle } from '../navigation.mjs';

export function Header({ active, onAdd, query, onQueryChange }) {
  return (
    <header className="header">
      <div>
        <h1>{getRouteTitle(active)}</h1>
      </div>
      <div className="header-actions">
        <ButtonLink href="/admin" aria-label="Telegram settings" title="Telegram settings">
          <Icon name="integrations" />
        </ButtonLink>
        <label className="search">
          <Icon name="search" />
          <input
            aria-label="Search workspace"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search workspace"
          />
        </label>
        <IconButton icon="plus" label="Add record" onClick={onAdd} />
      </div>
    </header>
  );
}
