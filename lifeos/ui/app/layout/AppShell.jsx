import React, { useEffect, useImperativeHandle, useState } from 'react';
import { IconButton } from '../../shared/ui/Button.jsx';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { readSidebarPreference, writeSidebarPreference } from './sidebar-preference.mjs';
import { AccentProvider } from './AccentPicker.jsx';
import { Header, LargeTitle } from './Header.jsx';
import { Sidebar } from './Sidebar.jsx';
import { MobileNavigation } from './MobileNavigation.jsx';
import { scrollToStart, useWorkspaceScroll } from './useWorkspaceScroll.mjs';
import { RecoveryNotice } from './RecoveryNotice.jsx';
import { CommandPalette } from '../../features/workspace-search/CommandPalette.jsx';
import { rememberSearchResult } from '../../features/workspace-search/command-model.mjs';
import { isNotesRoute } from '../../features/notes/notes-routes.mjs';

function actionNotice(retry, undo, favoriteRetry) {
  if (retry) return 'Task changes not confirmed.';
  if (undo) return undo.op === 'restore' ? 'Task archived' : 'Task completed';
  if (favoriteRetry) return 'Change not confirmed.';
  return '';
}

export function AppShell({
  active,
  contentReady,
  heading,
  weekNavigation,
  favorite,
  catalog,
  onNavigate,
  onSearch,
  search,
  onAdd,
  onDrafts,
  query,
  onQueryChange,
  notice,
  retries = new Map(),
  retryInline,
  undo,
  onUndo,
  onRefresh,
  refreshing,
  refreshFailed,
  syncedAt,
  sectionPartial,
  inboxSort,
  onInboxSortChange,
  inboxSortDisabled,
  projectMenu,
  sectionMenu,
  onOpenNotes,
  children,
  overlays,
}) {
  // Opening search keeps the route's existing React children intact, including
  // large task trees and editors. The workspace can dismiss it on access changes.
  const [searchOpen, setSearchOpen] = useState(false);
  const [recent, setRecent] = useState([]);
  useImperativeHandle(
    search.ref,
    () => ({
      open: () => setSearchOpen(true),
      close: () => setSearchOpen(false),
    }),
    [],
  );
  const [collapsed, setCollapsed] = useState(readSidebarPreference);
  useEffect(() => writeSidebarPreference(collapsed), [collapsed]);
  const catalogReady = Boolean(catalog?.ready || catalog?.error);
  const tabReady =
    active === 'browse' ? catalogReady : contentReady && (active !== 'favorites' || catalogReady);
  useWorkspaceScroll(active, tabReady, Boolean(query));
  const selectFromBar = (route) => {
    if (active === route) scrollToStart();
    else onNavigate(route);
  };
  const notesMode = isNotesRoute(active);
  const largeTitle = !notesMode && !query;
  const taskRetry = retryInline || retries.size > 0 || undo?.phase === 'unknown';
  const favoriteRetry = favorite?.phase === 'unknown' || favorite?.archivePending;
  const message = notice || actionNotice(taskRetry, undo, favoriteRetry);
  const refreshWarning = refreshFailed && !message;
  const sidebarClass = collapsed && !notesMode ? ' is-sidebar-collapsed' : '';
  const notesClass = notesMode ? ' is-notes-workspace' : '';
  const layoutClass =
    (notesMode && ' main-scroll-notes') ||
    {
      home: ' main-scroll-overview',
      browse: ' main-scroll-browse',
      week: ' main-scroll-week',
      calendar: ' main-scroll-calendar',
      journal: ' main-scroll-journal',
    }[active] ||
    (active.startsWith('page:') ? ' main-scroll-overview' : '');

  return (
    <AccentProvider>
      <div className={'app-shell' + sidebarClass + notesClass}>
        {!notesMode && (
          <Sidebar
            active={active}
            catalog={catalog}
            onNavigate={selectFromBar}
            onSearch={onSearch}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((value) => !value)}
          />
        )}
        <main id="main-content" tabIndex={-1}>
          {!notesMode && (
            <Header
              key={active}
              largeTitle={largeTitle}
              active={active}
              heading={heading}
              weekNavigation={weekNavigation}
              favorite={favorite}
              onNavigate={onNavigate}
              onSearch={onSearch}
              onAdd={(event) => !searchOpen && onAdd(event)}
              onDrafts={() => !searchOpen && onDrafts()}
              query={query}
              onQueryChange={onQueryChange}
              onRefresh={onRefresh}
              refreshing={refreshing}
              syncedAt={syncedAt}
              inboxSort={inboxSort}
              onInboxSortChange={onInboxSortChange}
              inboxSortDisabled={inboxSortDisabled}
              projectMenu={projectMenu}
              sectionMenu={
                searchOpen && sectionMenu ? { ...sectionMenu, sectionDisabled: true } : sectionMenu
              }
              onOpenNotes={onOpenNotes}
            />
          )}
          {(message || refreshWarning) && (
            <div className="notice" role="status" data-refresh={refreshWarning || undefined}>
              <span>{message || 'Could not refresh. Your last confirmed changes are shown.'}</span>
              {refreshWarning && (
                <IconButton
                  icon="refresh"
                  label="Retry refresh"
                  variant="ghost"
                  busy={refreshing}
                  onClick={onRefresh}
                />
              )}
              {undo && (
                <button
                  type="button"
                  title={
                    'Undo ' +
                    (undo.op === 'restore' ? 'archive' : 'completion') +
                    ' of ' +
                    undo.title
                  }
                  disabled={undo.phase === 'saving'}
                  aria-busy={undo.phase === 'saving' || undefined}
                  onClick={onUndo}
                >
                  <BusyContent busy={undo.phase === 'saving'}>
                    {undo.phase === 'unknown' ? 'Retry undo' : 'Undo'}
                  </BusyContent>
                </button>
              )}
              {favoriteRetry && (
                <button onClick={favorite.retry}>
                  {favorite.archivePending ? 'Retry project archive' : 'Retry favorite change'}
                </button>
              )}
              {retryInline && <button onClick={retryInline}>Retry task creation</button>}
              {[...retries].map(([id, retry]) => (
                <button key={id} title={'Retry ' + retry.title} onClick={retry.run}>
                  {retries.size === 1 ? 'Retry' : 'Retry ' + retry.title}
                </button>
              ))}
            </div>
          )}
          <div className={'main-scroll' + layoutClass}>
            {largeTitle && <LargeTitle active={active} heading={heading} onNavigate={onNavigate} />}
            <RecoveryNotice onActivity={() => onNavigate('activity')} />
            {sectionPartial && <p className="warning">Only the first 250 sections are shown.</p>}
            {children}
          </div>
        </main>
        {!notesMode && (
          <MobileNavigation active={active} catalog={catalog} onNavigate={selectFromBar} />
        )}
        {searchOpen && (
          <CommandPalette
            catalog={catalog.records}
            loadedRecords={search.loadedRecords}
            recent={recent}
            onRemember={(entry) => setRecent((previous) => rememberSearchResult(previous, entry))}
            viewFilter={search.viewFilter}
            viewTitle={heading?.title}
            onFilter={onQueryChange}
            onClose={() => setSearchOpen(false)}
            onNavigate={onNavigate}
            onOpen={search.onOpen}
            onAdd={search.onAdd}
          />
        )}
        {overlays}
      </div>
    </AccentProvider>
  );
}
