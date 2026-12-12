import React, { useContext, useState } from 'react';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { FilterPreferences } from '../../features/task-filters/useFilterPreferences.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { readExpandedAreas, writeExpandedAreas } from '../../app/layout/sidebar-preference.mjs';
import { quickNavigation, workspaceNavigation, secondaryNavigation } from '../../app/navigation.mjs';

export function BrowsePage({ catalog, onNavigate, onSearch }) {
  const tree = catalog?.tree || buildNavigationCatalog(catalog?.records);
  const favorites = tree.favorites;
  const preferences = useContext(FilterPreferences);
  const pinnedFilters = (preferences?.filters || []).filter((filter) => filter.favorite);
  const [expanded, setExpanded] = useState(readExpandedAreas);
  const navigate = (id) => {
    if (id === 'search' && onSearch) onSearch();
    else onNavigate(id);
  };
  const entry = ([id, label, icon, record]) => (
    <button key={id} type="button" onClick={() => navigate(id)}>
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
      prefix="browse"
    />
  );
  return (
    <section className="browse-page" aria-label="Browse workspace">
      <nav aria-label="Browse workspace">
        <section className="browse-group" aria-label="Quick access">
          {quickNavigation.map(entry)}
        </section>
        {(favorites.length > 0 || pinnedFilters.length > 0) && (
          <section className="browse-group">
            <h3>Favorites</h3>
            {favorites.map(recordEntry)}
            {pinnedFilters.map((filter) => (
              <button
                key={filter.id}
                aria-label={'Open filter ' + filter.name}
                onClick={() => {
                  preferences.onApply(filter);
                }}
              >
                <Icon name="tags" />
                <span>{filter.name}</span>
              </button>
            ))}
          </section>
        )}
        <section className="browse-group">
          <h3>Workspace</h3>
          <details className="browse-area">
            <summary>
              <Icon name="areas" />
              <span>Areas</span>
            </summary>
            {tree.areas.map((area) =>
              area.projects.length + area.goals.length === 0 ? (
                recordEntry(area)
              ) : (
                <details key={area.id} className="browse-area">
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
          <details className="browse-area">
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
            <details className="browse-area">
              <summary>
                <Icon name="goals" />
                <span>Goals</span>
              </summary>
              {tree.standaloneGoals.map(recordEntry)}
            </details>
          )}
          {workspaceNavigation.map(entry)}
          {!catalog?.ready && !catalog?.error && (
              <p className="planning-caption" role="status">
                Loading workspace list…
              </p>
            )}
            {catalog?.partial && (
            <p className="planning-caption">Workspace list is partial.</p>
          )}
          {catalog?.error && (
            <button onClick={() => void catalog.refresh()}>Retry workspace list</button>
          )}
        </section>
        <section className="browse-group">
          <h3>More</h3>
          {[...secondaryNavigation, ['finance', 'Finance', 'finance']].map(entry)}
          <a href="/admin">
            <Icon name="integrations" />
            <span>Telegram settings</span>
          </a>
        </section>
      </nav>
    </section>
  );
}
