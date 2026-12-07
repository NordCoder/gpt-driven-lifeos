import React from 'react';
import { Header } from './Header.jsx';
import { Sidebar } from './Sidebar.jsx';
import { MobileNavigation } from './MobileNavigation.jsx';

export function AppShell({
  active,
  heading,
  catalog,
  onAddTask,
  onNavigate,
  onAdd,
  query,
  onQueryChange,
  notice,
  retryCompletion,
  onRefresh,
  refreshing,
  syncedAt,
  sectionPartial,
  children,
  overlays,
}) {
  const layoutClass =
    {
      home: ' main-scroll-overview',
      week: ' main-scroll-week',
      calendar: ' main-scroll-calendar',
      journal: ' main-scroll-journal',
    }[active] || (active.startsWith('page:') ? ' main-scroll-overview' : '');

  return (
    <div className="app-shell">
      <Sidebar active={active} catalog={catalog} onNavigate={onNavigate} />
      <main id="main-content" tabIndex={-1}>
        <Header
          key={active}
          active={active}
          heading={heading}
          onNavigate={onNavigate}
          onAdd={onAdd}
          query={query}
          onQueryChange={onQueryChange}
          onRefresh={onRefresh}
          refreshing={refreshing}
          syncedAt={syncedAt}
        />
        {notice && (
          <div className="notice" role="status">
            {notice}
            {retryCompletion && <button onClick={retryCompletion}>Retry</button>}
          </div>
        )}
        <div className={'main-scroll' + layoutClass}>
          {sectionPartial && <p className="warning">Only the first 250 sections are shown.</p>}
          {children}
        </div>
      </main>
      <MobileNavigation
        active={active}
        catalog={catalog}
        onNavigate={onNavigate}
        onAddTask={onAddTask}
        onAdd={onAdd}
      />
      {overlays}
    </div>
  );
}
