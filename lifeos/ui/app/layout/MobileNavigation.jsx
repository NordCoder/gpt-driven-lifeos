import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { FilterPreferences } from '../../features/task-filters/useFilterPreferences.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { NativeActionMenu, usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { createRecordOptions } from '../../features/record-editor/AddMenu.jsx';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { projectNavigationPath } from '../../features/workspace-navigation/project-tree.mjs';
import { readExpandedAreas, writeExpandedAreas } from './sidebar-preference.mjs';
import {
  mobileNavigation,
  quickNavigation,
  workspaceNavigation,
  secondaryNavigation,
} from '../navigation.mjs';

export function MobileNavigation({ active, catalog, onNavigate, onSearch, onAdd, onCreateKind }) {
  const tree = catalog?.tree || buildNavigationCatalog(catalog?.records);
  const favorites = tree.favorites;
  const preferences = useContext(FilterPreferences);
  const pinnedFilters = (preferences?.filters || []).filter((filter) => filter.favorite);
  const [browse, setBrowse] = useState(false);
  const [expanded, setExpanded] = useState(readExpandedAreas);
  const path = active.startsWith('project:') ? projectNavigationPath(tree, active.slice(8)) : null;
  const revealNested = path && path.ancestors.length > (path.group === 'areas' ? 1 : 0);
  const ancestorKey = path?.ancestors.join(',') || '';
  useEffect(() => {
    if (!browse) return;
    setExpanded({
      ...readExpandedAreas(),
      ...Object.fromEntries(
        ancestorKey
          .split(',')
          .filter(Boolean)
          .map((id) => [id, true]),
      ),
    });
  }, [browse, ancestorKey]);
  const browsePanel = useRef(null);
  const browseTrigger = useRef(null);
  const close = () => setBrowse(false);
  const nativeCreate = Boolean(onCreateKind && usesNativeActionMenu());
  const createActions = createRecordOptions.map(([kind, title]) => ({
    label: title,
    onSelect: () => {
      close();
      onCreateKind(kind);
    },
  }));
  const mobile = useMobileSheet(browsePanel, {
    enabled: browse,
    onEscape: close,
    initialFocus: '[aria-label="Close browse"]',
    returnFocus: browseTrigger,
  });
  useEffect(() => {
    if (!mobile) setBrowse(false);
  }, [mobile]);
  useEffect(() => setBrowse(false), [active]);

  const navigate = (id) => {
    close();
    if (id === 'search' && onSearch) onSearch();
    else onNavigate(id);
  };
  const entry = ([id, label, icon, record]) => (
    <button key={id} aria-current={active === id ? 'page' : undefined} onClick={() => navigate(id)}>
      <RecordAppearance record={record} fallback={icon} />
      <span>{label}</span>
    </button>
  );
  const recordEntry = (record) =>
    entry([recordRoute(record), record.title, recordIcon(record), record]);
  const projectEntries = (nodes) => (
    <ProjectTree
      nodes={nodes}
      expanded={expanded}
      onToggle={(id, open) => {
        const next = { ...expanded, [id]: open };
        setExpanded(next);
        writeExpandedAreas({ ...readExpandedAreas(), ...next });
      }}
      entry={recordEntry}
      prefix="mobile"
    />
  );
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
              {/* No native select in the newly mounted Browse sheet: the
                  opening touch must never be retargeted to a command picker. */}
              <button
                type="button"
                className="mobile-browse-create"
                onClick={(event) => {
                  close();
                  onAdd(event);
                }}
              >
                <Icon name="plus" /> Add record
              </button>
              <nav aria-label="Browse workspace">
                <section className="mobile-browse-group" aria-label="Quick access">
                  {quickNavigation.map(entry)}
                </section>
                {(favorites.length > 0 || pinnedFilters.length > 0) && (
                  <section className="mobile-browse-group">
                    <h3>Favorites</h3>
                    {favorites.map(recordEntry)}
                    {pinnedFilters.map((filter) => (
                      <button
                        key={filter.id}
                        aria-label={'Open filter ' + filter.name}
                        onClick={() => {
                          close();
                          preferences.onApply(filter);
                        }}
                      >
                        <Icon name="tags" />
                        <span>{filter.name}</span>
                      </button>
                    ))}
                  </section>
                )}
                <section className="mobile-browse-group">
                  <h3>Workspace</h3>
                  <details
                    className="mobile-browse-area"
                    open={(revealNested && path.group === 'areas') || undefined}
                  >
                    <summary>
                      <Icon name="areas" />
                      <span>Areas</span>
                    </summary>
                    {tree.areas.map((area) =>
                      area.projects.length + area.goals.length === 0 ? (
                        recordEntry(area)
                      ) : (
                        <details
                          key={area.id}
                          className="mobile-browse-area"
                          open={(revealNested && path.ancestors.includes(area.id)) || undefined}
                        >
                          <summary>
                            <RecordAppearance record={area} fallback="areas" />
                            <span>{area.title}</span>
                            <small>{area.projects.length + area.goals.length}</small>
                          </summary>
                          {entry([recordRoute(area), 'Open ' + area.title, 'areas', area])}
                          {area.goals.map(recordEntry)}
                          {projectEntries(area.projects)}
                        </details>
                      ),
                    )}
                    {!tree.areas.length && <p className="planning-caption">No areas yet</p>}
                  </details>
                  <details
                    className="mobile-browse-area"
                    open={(revealNested && path.group === 'projects') || undefined}
                  >
                    <summary>
                      <Icon name="projects" />
                      <span>Projects</span>
                    </summary>
                    {projectEntries(tree.standaloneProjects)}
                    {!tree.standaloneProjects.length && (
                      <p className="planning-caption">No independent projects</p>
                    )}
                  </details>
                  {tree.standaloneGoals.length > 0 && (
                    <details className="mobile-browse-area">
                      <summary>
                        <Icon name="goals" />
                        <span>Goals</span>
                      </summary>
                      {tree.standaloneGoals.map(recordEntry)}
                    </details>
                  )}
                  {workspaceNavigation.map(entry)}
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
          ref={browseTrigger}
          type="button"
          className={browse || !mobileNavigation.some(([id]) => id === active) ? 'active' : ''}
          aria-expanded={browse}
          aria-controls={browse ? 'mobile-browse' : undefined}
          onClick={() => setBrowse((open) => !open)}
        >
          <Icon name="more" />
          <small>Browse</small>
        </button>
        {nativeCreate ? (
          <NativeActionMenu
            className="mobile-add"
            label="Add record"
            disabled={browse}
            triggerIcon={<Icon name="plus" />}
            actions={createActions}
          />
        ) : (
          <button
            type="button"
            className="mobile-add"
            aria-label="Add record"
            title="Add record"
            disabled={browse}
            onClick={(event) => {
              close();
              onAdd(event);
            }}
          >
            <Icon name="plus" />
          </button>
        )}
      </nav>
    </>
  );
}
