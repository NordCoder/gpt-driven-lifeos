import React, { useLayoutEffect, useRef } from 'react';
import {
  ListPlus,
  Archive,
  Files,
  ChevronRight,
  FileText,
  Plus,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle, mobileNavigation } from '../navigation.mjs';
import { InboxMenu } from '../../pages/inbox/InboxMenu.jsx';
import { TaskViewMenu } from '../../features/task-sections/TaskViewMenu.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { WeekNavigation } from '../../pages/week/WeekNavigation.jsx';

export function Header({
  active,
  heading,
  weekNavigation,
  favorite,
  onNavigate,
  onSearch,
  onAdd,
  onDrafts,
  query,
  onQueryChange,
  onRefresh,
  refreshing,
  syncedAt,
  inboxSort,
  onInboxSortChange,
  inboxSortDisabled,
  projectMenu,
  sectionMenu,
  onOpenNotes,
}) {
  const favoriteActions = favorite?.record
    ? [
        {
          label: favorite.record.data?.favorite ? 'Remove from Favorites' : 'Pin to Favorites',
          icon: Star,
          disabled: Boolean(favorite.phase),
          onSelect: favorite.toggle,
        },
        ...(favorite.record.kind === 'Project'
          ? [
              {
                label: 'Archive project',
                icon: Archive,
                disabled: Boolean(favorite.phase),
                onSelect: favorite.archive,
                nativeGroup: 'Workspace',
              },
            ]
          : []),
      ]
    : [];
  const pageMenu =
    sectionMenu ||
    favorite?.record ||
    onOpenNotes ||
    active.includes(':') ||
    ['today', 'week', 'tasks', 'browse'].includes(active);
  const creationActions = [
    { label: 'Task drafts', icon: Files, onSelect: onDrafts },
    { label: 'Add record', icon: ListPlus, onSelect: (_, event) => onAdd(event) },
  ];
  const header = useRef(null);
  useLayoutEffect(() => {
    if (active !== 'inbox' || query || !header.current) return;
    const node = header.current;
    let distance;
    let previous;
    const update = () => {
      const progress = Math.min(1, Math.max(0, window.scrollY / distance));
      if (progress === previous) return;
      previous = progress;
      node.style.setProperty('--inbox-blur', String(progress));
      node.classList.toggle('is-condensed', progress === 1);
    };
    const measure = () => {
      // The title shares the action row. The safe area above it never scrolls.
      distance = Math.max(
        1,
        node.clientHeight - (parseFloat(window.getComputedStyle(node).paddingTop) || 0),
      );
      update();
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
      node.style.removeProperty('--inbox-blur');
      node.classList.remove('is-condensed');
    };
  }, [active, query]);
  const savingFavorite = favorite?.phase === 'saving';
  return (
    <header
      ref={header}
      className={
        'header' +
        (mobileNavigation.some(([id]) => id === active) ? ' is-tab-root' : '') +
        (active === 'today' ? ' today-header' : '') +
        (active === 'inbox' ? ' inbox-header' : '') +
        (active === 'browse' ? ' browse-header' : '') +
        (active === 'week' && weekNavigation ? ' week-header' : '') +
        (projectMenu ? ' project-header' : '') +
        (projectMenu?.status && projectMenu.status !== 'all' ? ' has-task-status-filter' : '')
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
        <h1>
          {heading?.appearance && <RecordAppearance appearance={heading.appearance} size={20} />}
          {heading?.title || getRouteTitle(active)}
        </h1>
        {heading?.subtitle && !query && <small>{heading.subtitle}</small>}
        {query && (
          <button
            type="button"
            className="view-filter-chip"
            aria-label="Clear view filter"
            title={'Filter: ' + query}
            onClick={() => onQueryChange('')}
          >
            <span>{query}</span>
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="header-actions">
        <IconButton
          icon="search"
          label="Search workspace"
          variant="ghost"
          className="header-search"
          aria-haspopup="dialog"
          onClick={onSearch}
        />
        {active === 'home' && !pageMenu && (
          <ActionMenu label="Overview options" variant="system" actions={creationActions} />
        )}
        {active === 'inbox' ? (
          <InboxMenu
            creationActions={creationActions}
            sort={inboxSort}
            onSortChange={onInboxSortChange}
            sortDisabled={inboxSortDisabled}
            onAddSection={sectionMenu?.onAddSection}
            sectionDisabled={sectionMenu?.sectionDisabled}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : projectMenu ? (
          <TaskViewMenu
            label="Project options"
            {...projectMenu}
            creationActions={creationActions}
            favoriteActions={favoriteActions}
            onOpenNotes={onOpenNotes}
            savingFavorite={savingFavorite}
            onAddSection={sectionMenu?.onAddSection}
            sectionDisabled={sectionMenu?.sectionDisabled}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : pageMenu ? (
          <ActionMenu
            label={sectionMenu?.label || 'Page options'}
            variant="system"
            busy={refreshing || savingFavorite}
            disabled={savingFavorite}
            actions={[
              ...favoriteActions,
              ...(onOpenNotes ? [{ label: 'Notes', icon: FileText, onSelect: onOpenNotes }] : []),
              ...(sectionMenu
                ? [
                    {
                      label: 'Add section',
                      icon: Plus,
                      disabled: sectionMenu.sectionDisabled,
                      onSelect: sectionMenu.onAddSection,
                    },
                  ]
                : []),
              ...creationActions,
              {
                label: 'Refresh workspace',
                icon: RefreshCw,
                disabled: refreshing,
                onSelect: onRefresh,
              },
            ]}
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
      </div>
      {active === 'week' && weekNavigation && <WeekNavigation navigation={weekNavigation} />}
    </header>
  );
}
