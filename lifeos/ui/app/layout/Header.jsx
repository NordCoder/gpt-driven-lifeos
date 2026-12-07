import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { ButtonLink, IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle, viewSupportsFilter } from '../navigation.mjs';

export function Header({ active, onAdd, query, onQueryChange, onRefresh, refreshing, syncedAt }) {
  return (
    <header className="header">
      <div>
        <h1>{getRouteTitle(active)}</h1>
      </div>
      <div className="header-actions">
        <ButtonLink
          variant="ghost"
          href="/admin"
          aria-label="Telegram settings"
          title="Telegram settings"
        >
          <Icon name="integrations" />
        </ButtonLink>
        {viewSupportsFilter(active) && (
          <label className="search">
            <Icon name="search" />
            <input
              aria-label="Filter this view"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Filter this view"
            />
          </label>
        )}
        <IconButton
          icon="refresh"
          label="Refresh workspace"
          variant="ghost"
          title={
            refreshing
              ? 'Refreshing…'
              : syncedAt
                ? 'Last refreshed ' + new Date(syncedAt).toLocaleTimeString()
                : 'Refresh workspace'
          }
          disabled={refreshing}
          onClick={onRefresh}
          className={refreshing ? 'workspace-refreshing' : ''}
        />
        <IconButton icon="plus" label="Add record" onClick={onAdd} />
      </div>
    </header>
  );
}
