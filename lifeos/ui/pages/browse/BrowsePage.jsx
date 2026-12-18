import { vaultScopeOf } from '../../../domain/journal.mjs';
import { documentRouteFor } from '../../features/notes/notes-routes.mjs';
import React, { useContext, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Star } from 'lucide-react';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { FilterPreferences } from '../../features/task-filters/useFilterPreferences.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { readExpandedAreas, writeExpandedAreas } from '../../app/layout/sidebar-preference.mjs';
import {
  quickNavigation,
  workspaceNavigation,
  secondaryNavigation,
} from '../../app/navigation.mjs';
import { readBrowseGroup, writeBrowseGroup } from './browse-preferences.mjs';
import { useBrowseScroll } from './useBrowseScroll.mjs';

const browseQuick = quickNavigation.filter(([id]) => !['inbox', 'today', 'week'].includes(id));

function BrowseGroup({ title, icon, onAdd, children }) {
  const group = title.toLowerCase();
  const [open, setOpen] = useState(() => readBrowseGroup(group));
  const id = 'browse-group-' + group;
  const changeOpen = (next) => {
    setOpen(next);
    writeBrowseGroup(group, next);
  };
  return (
    <section className="browse-group">
      <header className="browse-group-heading">
        <h3>
          <button
            type="button"
            className="browse-group-toggle"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => changeOpen(!open)}
          >
            {icon === 'star' ? <Star size={19} aria-hidden="true" /> : <Icon name={icon} />}
            <span>{title}</span>
            <ChevronDown
              className={'browse-group-chevron' + (open ? ' is-expanded' : '')}
              size={18}
              aria-hidden="true"
            />
          </button>
        </h3>
        {onAdd && (
          <button
            type="button"
            className="browse-group-add"
            aria-label={'Add ' + title.replace(/s$/, '').toLowerCase()}
            onClick={() => {
              changeOpen(true);
              onAdd();
            }}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
      </header>
      <AnimatedDisclosure open={open} id={id} className="browse-group-content">
        <div className="browse-card">{children}</div>
      </AnimatedDisclosure>
    </section>
  );
}

function BrowseRow({ icon, record, children, onClick, href, label }) {
  const contents = (
    <>
      <span className="browse-icon">
        <RecordAppearance record={record} fallback={icon} size={21} />
      </span>
      <span className="browse-row-label">{children}</span>
    </>
  );
  return href ? (
    <a className="browse-row" href={href}>
      {contents}
    </a>
  ) : (
    <button className="browse-row" type="button" aria-label={label} onClick={onClick}>
      {contents}
    </button>
  );
}

export function BrowsePage({
  favoritesOnly = false,
  notes = {},
  notesPending,
  notesPartial,
  notesFailed,
  onRetry,
  catalog,
  onNavigate,
  onSearch,
  onAdd,
}) {
  const tree = catalog?.tree || buildNavigationCatalog(catalog?.records);
  const favorites = tree.favorites;
  const pins = [...(notes.NoteFolder || []), ...(notes.JournalEntry || [])].filter(
    (item) => item.data.favorite && !item.archived_at,
  );
  function openPin(item) {
    if (item.kind === 'JournalEntry') return onNavigate(documentRouteFor(item));
    const space = vaultScopeOf(item);
    onNavigate(space?.ownerId ? 'notes:' + space.type + ':' + space.ownerId : 'journal', item.id);
  }
  const preferences = useContext(FilterPreferences);
  const pinnedFilters = (preferences?.filters || []).filter((filter) => filter.favorite);
  const [expanded, setExpanded] = useState(readExpandedAreas);
  const toggle = (id, open) => {
    const next = { ...expanded, [id]: open };
    setExpanded(next);
    writeExpandedAreas({ ...readExpandedAreas(), [id]: open });
  };
  const navigate = (id) => {
    if (id === 'search' && onSearch) onSearch();
    else onNavigate(id);
  };
  const entry = ([id, label, icon, record]) => (
    <BrowseRow key={id} icon={icon} record={record} onClick={() => navigate(id)}>
      {label}
    </BrowseRow>
  );
  const recordEntry = (record) =>
    entry([recordRoute(record), record.title, recordIcon(record), record]);
  const projectEntries = (nodes) => (
    <ProjectTree
      nodes={nodes}
      expanded={expanded}
      onToggle={toggle}
      entry={recordEntry}
      prefix="browse"
    />
  );
  const ready = Boolean(catalog?.ready || catalog?.error);
  useBrowseScroll(ready && !favoritesOnly);
  const favoriteRows = favoritesOnly && (
    <>
      {favorites.map(recordEntry)}
      {pins.map((item) => (
        <BrowseRow
          key={item.id}
          icon={item.kind === 'NoteFolder' ? 'projects' : 'journal'}
          onClick={() => openPin(item)}
        >
          {item.kind === 'NoteFolder' ? item.data.folder : item.title}
        </BrowseRow>
      ))}
      {pinnedFilters.map((filter) => (
        <BrowseRow
          key={filter.id}
          icon="tags"
          label={'Open filter ' + filter.name}
          onClick={() => preferences.onApply(filter)}
        >
          {filter.name}
        </BrowseRow>
      ))}
    </>
  );
  if (favoritesOnly)
    return (
      <section className="browse-list" aria-label="Favorites" aria-busy={!ready}>
        <div className="browse-card">
          {favoriteRows}
          {ready &&
            !catalog?.error &&
            !catalog?.partial &&
            !pins.length &&
            !notesFailed &&
            !notesPending &&
            !favorites.length &&
            !pinnedFilters.length && (
              <p className="browse-empty">
                Pin a note, folder, project, area, goal or filter to see it here.
              </p>
            )}
        </div>
        {notesFailed && (
          <button className="ghost-button" onClick={onRetry}>
            Retry notes
          </button>
        )}
        {(notesPartial || catalog?.partial) && (
          <p className="planning-caption">Favorites may be incomplete.</p>
        )}
        {catalog?.error && (
          <button className="ghost-button" onClick={() => void catalog.refresh()}>
            Retry favorites
          </button>
        )}
      </section>
    );
  return (
    <section className="browse-page browse-list" aria-label="Browse workspace" aria-busy={!ready}>
      <nav aria-label="Browse navigation">
        <section className="browse-card browse-quick" aria-label="Quick access">
          {browseQuick.map(entry)}
          {workspaceNavigation.map(entry)}
        </section>
        <BrowseGroup title="Areas" icon="areas" onAdd={() => onAdd('Area')}>
          {tree.areas.map((area) => {
            const hasChildren = area.projects.length + area.goals.length > 0;
            const open = Boolean(expanded[area.id]);
            const id = 'browse-area-' + area.id;
            return (
              <div className="browse-area-node" key={area.id}>
                <div className="browse-area-heading">
                  {recordEntry(area)}
                  {hasChildren && (
                    <button
                      className="browse-area-toggle"
                      type="button"
                      aria-label={(open ? 'Collapse ' : 'Expand ') + area.title}
                      aria-expanded={open}
                      aria-controls={id}
                      onClick={() => toggle(area.id, !open)}
                    >
                      <ChevronRight className={open ? 'is-expanded' : ''} size={17} />
                    </button>
                  )}
                </div>
                {hasChildren && (
                  <AnimatedDisclosure open={open} id={id} className="browse-area-children">
                    {area.goals.map(recordEntry)}
                    {projectEntries(area.projects)}
                  </AnimatedDisclosure>
                )}
              </div>
            );
          })}
          {ready && !tree.areas.length && <p className="browse-empty">No areas yet</p>}
          <BrowseRow icon="areas" onClick={() => navigate('areas')}>
            All areas
          </BrowseRow>
        </BrowseGroup>
        <BrowseGroup title="Projects" icon="projects" onAdd={() => onAdd('Project')}>
          {projectEntries(tree.standaloneProjects)}
          {ready && !tree.standaloneProjects.length && (
            <p className="browse-empty">No independent projects</p>
          )}
          <BrowseRow icon="projects" onClick={() => navigate('projects')}>
            All projects
          </BrowseRow>
        </BrowseGroup>
        <BrowseGroup title="Goals" icon="goals" onAdd={() => onAdd('Goal')}>
          {tree.standaloneGoals.map(recordEntry)}
          {ready && !tree.standaloneGoals.length && (
            <p className="browse-empty">No independent goals</p>
          )}
          <BrowseRow icon="goals" onClick={() => navigate('goals')}>
            All goals
          </BrowseRow>
        </BrowseGroup>
        {!ready && (
          <p className="planning-caption" role="status">
            Loading workspace list…
          </p>
        )}
        {catalog?.partial && <p className="planning-caption">Workspace list is partial.</p>}
        {catalog?.error && (
          <button className="ghost-button" onClick={() => void catalog.refresh()}>
            Retry workspace list
          </button>
        )}
        <BrowseGroup title="More" icon="more">
          {secondaryNavigation.map(entry)}
          <BrowseRow icon="integrations" href="/admin">
            Telegram settings
          </BrowseRow>
        </BrowseGroup>
      </nav>
    </section>
  );
}
