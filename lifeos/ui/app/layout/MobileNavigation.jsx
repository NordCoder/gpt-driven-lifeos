import React, { useRef, useState } from 'react';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { mobileNavigation, primaryNavigation, secondaryNavigation } from '../navigation.mjs';

export function MobileNavigation({ active, catalog, onNavigate, onAddTask, onAdd }) {
  const tree = buildNavigationCatalog(catalog?.records);
  const [browse, setBrowse] = useState(false);
  const browsePanel = useRef(null);
  const close = () => setBrowse(false);
  useMobileSheet(browsePanel, { enabled: browse, onEscape: close });

  const navigate = (id) => {
    close();
    onNavigate(id);
  };
  const entry = ([id, label, icon]) => (
    <button key={id} aria-current={active === id ? 'page' : undefined} onClick={() => navigate(id)}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
  const recordEntry = (record) => entry([recordRoute(record), record.title, recordIcon(record)]);
  return (
    <>
      {browse && (
        <div className="mobile-browse-backdrop" onClick={close}>
          <div
            ref={browsePanel}
            className="mobile-browse"
            id="mobile-browse"
            role="dialog"
            aria-modal="true"
            aria-label="Browse workspace"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobile-sheet-heading">
              <h2>Browse</h2>
              <button className="ghost-button" aria-label="Close browse" onClick={close}>
                ×
              </button>
            </div>
            <div className="mobile-browse-content">
              <button
                className="mobile-browse-create"
                onClick={() => {
                  close();
                  onAdd();
                }}
              >
                <Icon name="plus" /> Add record
              </button>
              <nav aria-label="Browse workspace">
                <section className="mobile-browse-group" aria-label="Quick access">
                  {primaryNavigation.slice(0, 7).map(entry)}
                </section>
                {tree.favorites.length > 0 && (
                  <section className="mobile-browse-group">
                    <h3>Favorites</h3>
                    {tree.favorites.map(recordEntry)}
                  </section>
                )}
                <section className="mobile-browse-group">
                  <h3>Workspace</h3>
                  {primaryNavigation.slice(7).map(entry)}
                  {tree.areas.map((area) => (
                    <details key={area.id} className="mobile-browse-area">
                      <summary>
                        <Icon name="areas" />
                        <span>{area.title}</span>
                        <small>{area.projects.length + area.goals.length}</small>
                      </summary>
                      {entry([recordRoute(area), 'Open ' + area.title, 'areas'])}
                      {area.goals.map(recordEntry)}
                      {area.projects.map(recordEntry)}
                    </details>
                  ))}
                  {tree.standaloneProjects.map(recordEntry)}
                  {tree.pages.filter((page) => !page.data?.favorite).map(recordEntry)}
                  {catalog?.partial && (
                    <p className="planning-caption">Workspace list is partial.</p>
                  )}
                  {catalog?.error && (
                    <button onClick={() => void catalog.refresh()}>Retry workspace list</button>
                  )}
                </section>
                <section className="mobile-browse-group">
                  <h3>More</h3>
                  {[...secondaryNavigation, ['finance', 'Finance', 'finance']].map(entry)}
                  <a href="/admin">
                    <Icon name="integrations" />
                    <span>Telegram settings</span>
                  </a>
                </section>
              </nav>
            </div>
          </div>
        </div>
      )}
      <nav className="mobile-nav" aria-label="Primary navigation">
        {mobileNavigation.map(([id, label, icon]) => (
          <button
            key={id}
            className={active === id ? 'active' : ''}
            aria-current={active === id ? 'page' : undefined}
            onClick={() => navigate(id)}
          >
            <Icon name={icon} />
            <small>{label}</small>
          </button>
        ))}
        <button
          className={browse || !mobileNavigation.some(([id]) => id === active) ? 'active' : ''}
          aria-expanded={browse}
          aria-controls={browse ? 'mobile-browse' : undefined}
          onClick={() => setBrowse((open) => !open)}
        >
          <Icon name="more" />
          <small>Browse</small>
        </button>
        <button
          className="mobile-add"
          aria-label="Add task"
          title="Add task"
          onClick={() => {
            close();
            onAddTask();
          }}
        >
          <Icon name="plus" />
        </button>
      </nav>
    </>
  );
}
