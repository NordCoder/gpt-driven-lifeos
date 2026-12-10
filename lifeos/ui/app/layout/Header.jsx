import React, { useRef, useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { ChevronRight, Star } from 'lucide-react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle, viewSupportsFilter } from '../navigation.mjs';
import { InboxMenu } from '../../pages/inbox/InboxMenu.jsx';
import { TaskViewMenu } from '../../features/task-sections/TaskViewMenu.jsx';

export function Header({
  active,
  heading,
  favorite,
  onNavigate,
  onAdd,
  query,
  onQueryChange,
  onRefresh,
  refreshing,
  syncedAt,
  inboxSort,
  onInboxSortChange,
  inboxSortDisabled,
  projectMenu,
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filter = useRef(null);
  const expanded = filterOpen || Boolean(query);
  return (
    <header
      className={
        'header' +
        (active === 'inbox' ? ' inbox-header' : '') +
        (projectMenu ? ' project-header' : '') +
        (projectMenu?.status && projectMenu.status !== 'all' ? ' has-task-status-filter' : '') +
        (expanded ? ' mobile-filter-open' : '')
      }
    >
      <div className="header-title">
        {heading?.parents?.length > 0 && (
          <nav className="header-breadcrumbs" aria-label="Workspace path">
            {heading.parents.map((parent) => (
              <React.Fragment key={parent.route}>
                <button type="button" onClick={() => onNavigate(parent.route)} title={parent.title}>
                  {parent.title}
                </button>
                <ChevronRight size={13} aria-hidden="true" />
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1>{heading?.title || getRouteTitle(active)}</h1>
      </div>
      <div className="header-actions">
        {favorite?.record && (
          <button
            type="button"
            className="ghost-button header-favorite"
            aria-label={
              favorite.record.data?.favorite ? 'Remove from Favorites' : 'Pin to Favorites'
            }
            title={favorite.record.data?.favorite ? 'Remove from Favorites' : 'Pin to Favorites'}
            aria-pressed={Boolean(favorite.record.data?.favorite)}
            disabled={Boolean(favorite.phase)}
            aria-busy={favorite.phase === 'saving' || undefined}
            onClick={favorite.toggle}
          >
            {favorite.phase === 'saving' ? <Spinner /> : <Star size={18} aria-hidden="true" />}
          </button>
        )}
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
        {active === 'inbox' ? (
          <InboxMenu
            sort={inboxSort}
            onSortChange={onInboxSortChange}
            sortDisabled={inboxSortDisabled}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : projectMenu ? (
          <TaskViewMenu
            label="Project options"
            {...projectMenu}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : (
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
            busy={refreshing}
            onClick={onRefresh}
            className="workspace-refresh"
          />
        )}
        <IconButton icon="plus" label="Add record" onClick={onAdd} />
      </div>
    </header>
  );
}
