import React, { useEffect, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { readSidebarPreference, writeSidebarPreference } from './sidebar-preference.mjs';
import { StyleProvider, useWorkspaceStyle } from './WorkspaceStyle.jsx';
import { Header, LargeTitle } from './Header.jsx';
import { Sidebar } from './Sidebar.jsx';
import { MobileNavigation } from './MobileNavigation.jsx';
import { RecoveryNotice } from './RecoveryNotice.jsx';
import { isNotesRoute } from '../../features/notes/notes-routes.mjs';

export function AppShell({
  active,
  heading,
  weekNavigation,
  favorite,
  catalog,
  onNavigate,
  onSearch,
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
  const [collapsed, setCollapsed] = useState(readSidebarPreference);
  useEffect(() => writeSidebarPreference(collapsed), [collapsed]);
  const notesMode = isNotesRoute(active);
  const style = useWorkspaceStyle();
  const largeTitle = !notesMode && !query && (active === 'inbox' || style.enabled);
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
    <StyleProvider value={style}>
      <div className={'app-shell' + sidebarClass + notesClass}>
        {!notesMode && (
          <Sidebar
            active={active}
            catalog={catalog}
            onNavigate={onNavigate}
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
              onAdd={onAdd}
              onDrafts={onDrafts}
              query={query}
              onQueryChange={onQueryChange}
              onRefresh={onRefresh}
              refreshing={refreshing}
              syncedAt={syncedAt}
              inboxSort={inboxSort}
              onInboxSortChange={onInboxSortChange}
              inboxSortDisabled={inboxSortDisabled}
              projectMenu={projectMenu}
              sectionMenu={sectionMenu}
              onOpenNotes={onOpenNotes}
            />
          )}
          {(notice ||
            retryInline ||
            undo ||
            retries.size > 0 ||
            favorite?.phase === 'unknown' ||
            favorite?.archivePending) && (
            <div className="notice" role="status">
              <span>
                {notice ||
                  (retryInline || retries.size || undo?.phase === 'unknown'
                    ? 'Task changes not confirmed.'
                    : undo?.op === 'restore'
                      ? 'Task archived'
                      : undo
                        ? 'Task completed'
                        : 'Change not confirmed.')}
              </span>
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
              {(favorite?.phase === 'unknown' || favorite?.archivePending) && (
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
          <MobileNavigation active={active} catalog={catalog} onNavigate={onNavigate} />
        )}
        {overlays}
      </div>
    </StyleProvider>
  );
}
