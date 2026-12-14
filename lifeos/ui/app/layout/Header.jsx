import React from 'react';
import { NativeActionMenu, usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { createRecordOptions } from '../../features/record-editor/AddMenu.jsx';
import {
  ListPlus,
  PanelsTopLeft,
  ChevronRight,
  FileText,
  Plus,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { IconButton } from '../../shared/ui/Button.jsx';
import { getRouteTitle } from '../navigation.mjs';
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
  onCreateKind,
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
      ]
    : [];
  const overviewActions =
    active === 'home'
      ? [
          {
            label: 'Customize Overview',
            icon: PanelsTopLeft,
            onSelect: () => onNavigate('pages'),
          },
        ]
      : [];
  const pageMenu = sectionMenu || favorite?.record || onOpenNotes;
  const savingFavorite = favorite?.phase === 'saving';
  return (
    <header
      className={
        'header' +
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
          <ActionMenu label="Overview options" variant="system" actions={overviewActions} />
        )}
        {active === 'inbox' ? (
          <InboxMenu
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
              ...overviewActions,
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
        <IconButton icon="plus" label="Add record" onClick={onAdd} />
        {onCreateKind && usesNativeActionMenu() ? (
          <NativeActionMenu
            className="mobile-add"
            label="Add record"
            triggerIcon={<ListPlus size={21} aria-hidden="true" />}
            actions={createRecordOptions.map(([kind, label]) => ({
              label,
              onSelect: () => onCreateKind(kind),
            }))}
          />
        ) : (
          <button
            type="button"
            className="mobile-add"
            aria-label="Add record"
            title="Add record"
            onClick={onAdd}
          >
            <ListPlus size={21} aria-hidden="true" />
          </button>
        )}
      </div>
      {active === 'week' && weekNavigation && <WeekNavigation navigation={weekNavigation} />}
    </header>
  );
}
