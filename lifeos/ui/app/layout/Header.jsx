import React, { useLayoutEffect, useRef } from 'react';
import {
  Inbox,
  ListPlus,
  Archive,
  Files,
  ChevronRight,
  FileText,
  Plus,
  Pencil,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { IconButton } from '../../shared/ui/Button.jsx';
import { Icon } from '../../shared/ui/Icon.jsx';
import {
  getRouteTitle,
  mobileNavigation,
  primaryNavigation,
  secondaryNavigation,
} from '../navigation.mjs';
import { InboxMenu } from '../../pages/inbox/InboxMenu.jsx';
import { TaskViewMenu } from '../../features/task-sections/TaskViewMenu.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { WeekNavigation } from '../../pages/week/WeekNavigation.jsx';

function Breadcrumbs({ heading, onNavigate }) {
  return (
    heading?.parents?.length > 0 && (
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
    )
  );
}

const titleIcons = new Map(
  [...primaryNavigation, ...secondaryNavigation, ...mobileNavigation].map(([route, , icon]) => [
    route,
    icon,
  ]),
);
export function LargeTitle({ active, heading, onNavigate }) {
  const icon = titleIcons.get(active);
  return (
    <div className="page-heading">
      <Breadcrumbs heading={heading} onNavigate={onNavigate} />
      <div
        className={'page-heading-title' + (active === 'inbox' ? ' inbox-large-title' : '')}
        aria-hidden="true"
      >
        {!heading?.appearance && icon && (
          <span className="page-heading-icon">
            <Icon name={icon} />
          </span>
        )}
        {heading?.appearance && <RecordAppearance appearance={heading.appearance} size={28} />}
        {heading?.pending ? (
          <span className="heading-placeholder" />
        ) : (
          heading?.title || getRouteTitle(active)
        )}
      </div>
      {heading?.subtitle && <small>{heading.subtitle}</small>}
    </div>
  );
}

export function Header({
  largeTitle,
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
    if (!largeTitle || !header.current) return;
    const node = header.current;
    const title = node.parentElement.querySelector('.page-heading-title');
    if (!title) return;
    const search = active === 'browse' && node.parentElement.querySelector('.browse-search');
    const compactSearch = search && node.querySelector('.header-search');
    const update = () => {
      const bottom = node.getBoundingClientRect().bottom + 0.5;
      const condensed = title.getBoundingClientRect().bottom <= bottom;
      const searchVisible = search && search.getBoundingClientRect().bottom > bottom;
      node.classList.toggle('is-condensed', condensed);
      if (search && node.classList.contains('has-visible-search') !== searchVisible) {
        const previous = searchVisible ? compactSearch : search;
        const next = searchVisible ? search : compactSearch;
        const focused = document.activeElement === previous;
        node.classList.toggle('has-visible-search', searchVisible);
        if (focused) next?.focus({ preventScroll: true });
      }
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(title);
    if (search) observer?.observe(search);
    observer?.observe(node);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', update);
      node.classList.remove('is-condensed', 'has-visible-search');
    };
  }, [active, largeTitle, heading]);
  const savingFavorite = favorite?.phase === 'saving';
  return (
    <header
      ref={header}
      className={
        'header' +
        (largeTitle ? ' page-header' : '') +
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
        {!largeTitle && <Breadcrumbs heading={heading} onNavigate={onNavigate} />}
        <h1
          aria-busy={heading?.pending || undefined}
          aria-label={heading?.pending ? 'Loading workspace' : undefined}
        >
          {heading?.appearance && <RecordAppearance appearance={heading.appearance} size={20} />}
          {!heading?.pending && (heading?.title || getRouteTitle(active))}
        </h1>
        {!largeTitle && heading?.subtitle && !query && <small>{heading.subtitle}</small>}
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
              ...(active === 'week' && weekNavigation
                ? [
                    {
                      label: 'Unscheduled',
                      icon: Inbox,
                      selected: weekNavigation.poolOpen,
                      onSelect: weekNavigation.togglePool,
                    },
                  ]
                : []),
              ...(sectionMenu?.onEditArea
                ? [{ label: 'Edit area', icon: Pencil, onSelect: sectionMenu.onEditArea }]
                : []),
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
