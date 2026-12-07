import React, { useRef, useState } from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { ButtonLink, IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle, viewSupportsFilter } from '../navigation.mjs';

export function Header({ active, onAdd, query, onQueryChange, onRefresh, refreshing, syncedAt }) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filter = useRef(null);
  const expanded = filterOpen || Boolean(query);
  return (
    <header className={'header' + (expanded ? ' mobile-filter-open' : '')}>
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
          <label className="search header-filter">
            <Icon name="search" />
            <input
              ref={filter}
              aria-label="Filter this view"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Filter this view"
            />
          </label>
        )}
        {viewSupportsFilter(active) && (
          <IconButton
            icon="search"
            label={expanded ? 'Close filter' : 'Filter this view'}
            variant="ghost"
            className="mobile-filter-toggle"
            aria-expanded={expanded}
            onClick={() => {
              if (expanded) {
                onQueryChange('');
                setFilterOpen(false);
              } else {
                setFilterOpen(true);
                requestAnimationFrame(() => filter.current?.focus());
              }
            }}
          />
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
          className={'workspace-refresh' + (refreshing ? ' workspace-refreshing' : '')}
        />
        <IconButton icon="plus" label="Add record" onClick={onAdd} />
      </div>
    </header>
  );
}
