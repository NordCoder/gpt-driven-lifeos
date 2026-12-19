import React, { useContext, useEffect, useState } from 'react';
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { quickNavigation, workspaceNavigation, secondaryNavigation } from '../navigation.mjs';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { FilterPreferences } from '../../features/task-filters/useFilterPreferences.mjs';
import {
  readExpandedAreas,
  writeExpandedAreas,
  readSidebarGroup,
  writeSidebarGroup,
} from './sidebar-preference.mjs';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { AccentPicker } from './AccentPicker.jsx';
import { SidebarDate } from './SidebarDate.jsx';
import { ProjectTree } from '../../features/workspace-navigation/ProjectTree.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { projectNavigationPath } from '../../features/workspace-navigation/project-tree.mjs';

const lowerRoutes = new Set(['habits', 'tasks']);
const mainLinks = [
  ...quickNavigation.filter(([id]) => !lowerRoutes.has(id)),
  ...workspaceNavigation.filter(([id]) => id === 'journal'),
];
const workspaceLinks = [
  ...workspaceNavigation.filter(([id]) => id !== 'journal'),
  ...quickNavigation.filter(([id]) => lowerRoutes.has(id)).reverse(),
];

export function Sidebar({ active, catalog, onNavigate, onSearch, collapsed, onToggleCollapse }) {
  const [more, setMore] = useState(false);
  const [group, setGroup] = useState(() => (collapsed ? null : readSidebarGroup()));
  const [expanded, setExpanded] = useState(readExpandedAreas);
  useEffect(() => writeExpandedAreas(expanded), [expanded]);
  useEffect(() => writeSidebarGroup(group), [group]);
  const preferences = useContext(FilterPreferences);
  const pinnedFilters = (preferences?.filters || []).filter((filter) => filter.favorite);
  const tree = catalog?.tree || buildNavigationCatalog(catalog?.records);
  const path = active.startsWith('project:') ? projectNavigationPath(tree, active.slice(8)) : null;
  const ancestorKey = path?.ancestors.join(',') || '';
  const ancestorGroup = path?.group;
  useEffect(() => {
    if (!ancestorKey) return;
    setExpanded((previous) => ({
      ...previous,
      ...Object.fromEntries(ancestorKey.split(',').map((id) => [id, true])),
    }));
    if (!collapsed && window.matchMedia?.('(min-width: 1001px)').matches) setGroup(ancestorGroup);
  }, [active, ancestorKey, ancestorGroup, collapsed]);
  const navigate = (id) => {
    if (collapsed || window.matchMedia?.('(min-width: 761px) and (max-width: 1000px)').matches) {
      setGroup(null);
    }
    setMore(false);
    if (id === 'search' && onSearch) onSearch();
    else onNavigate(id);
  };
  const entry = (id, label, icon, record) => (
    <button
      key={id}
      aria-label={label}
      title={label}
      className={active === id ? 'nav-item active' : 'nav-item'}
      aria-current={active === id ? 'page' : undefined}
      onClick={() => navigate(id)}
    >
      <RecordAppearance record={record} fallback={icon} />
      <span>{label}</span>
    </button>
  );
  const recordEntry = (record) =>
    entry(recordRoute(record), record.title, recordIcon(record), record);
  const projectEntries = (nodes) => (
    <ProjectTree
      nodes={nodes}
      expanded={expanded}
      onToggle={(id, open) => setExpanded((previous) => ({ ...previous, [id]: open }))}
      entry={recordEntry}
      prefix="desktop"
    />
  );
  const groupEntry = (id, label, icon, children) => (
    <div className="sidebar-disclosure">
      <button
        type="button"
        className="nav-item sidebar-disclosure-trigger"
        aria-label={label}
        title={label}
        aria-expanded={group === id}
        aria-controls={'sidebar-group-' + id}
        onClick={() => {
          setMore(false);
          setGroup((previous) => (previous === id ? null : id));
        }}
      >
        <Icon name={icon} />
        <span>{label}</span>
        <ChevronRight size={14} className={group === id ? 'is-expanded' : ''} />
      </button>
      <AnimatedDisclosure open={group === id} id={'sidebar-group-' + id}>
        <div className="sidebar-disclosure-content">{children}</div>
      </AnimatedDisclosure>
    </div>
  );

  return (
    <aside className="sidebar">
      <div className="brand">
        <strong>LifeOS</strong>
        <button
          type="button"
          className="ghost-button sidebar-collapse"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls="workspace-sidebar-navigation"
          onClick={() => {
            setGroup(null);
            setMore(false);
            onToggleCollapse();
          }}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <nav id="workspace-sidebar-navigation" aria-label="Workspace">
        {mainLinks.map(([id, label, icon]) => entry(id, label, icon))}
        <div className="sidebar-group">
          {entry('favorites', 'Favorites', 'favorites')}
          {tree.favorites.map(recordEntry)}
          {pinnedFilters.map((filter) => (
            <button
              type="button"
              key={filter.id}
              className="nav-item"
              title={filter.name}
              aria-label={'Open filter ' + filter.name}
              onClick={() => {
                setGroup(null);
                setMore(false);
                preferences.onApply(filter);
              }}
            >
              <Icon name="tags" />
              <span>{filter.name}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-group">
          <div className="side-label">Workspace</div>
          {groupEntry(
            'areas',
            'Areas',
            'areas',
            tree.areas.length ? (
              tree.areas.map((area) => {
                const open =
                  expanded[area.id] ??
                  [area, ...area.goals, ...area.projects].some(
                    (record) => active === recordRoute(record),
                  );
                const hasChildren = area.goals.length + area.projects.length > 0;
                return (
                  <div className="sidebar-tree" key={area.id}>
                    <div className="sidebar-tree-heading">
                      {hasChildren ? (
                        <button
                          className="sidebar-tree-toggle"
                          aria-label={`${open ? 'Collapse' : 'Expand'} ${area.title}`}
                          aria-expanded={open}
                          onClick={() =>
                            setExpanded((previous) => ({ ...previous, [area.id]: !open }))
                          }
                        >
                          <ChevronRight size={14} className={open ? 'is-expanded' : ''} />
                        </button>
                      ) : (
                        <span className="sidebar-tree-spacer" aria-hidden="true" />
                      )}
                      {recordEntry(area)}
                    </div>
                    {hasChildren && (
                      <AnimatedDisclosure open={open} className="sidebar-tree-children">
                        {area.goals.map(recordEntry)}
                        {projectEntries(area.projects)}
                      </AnimatedDisclosure>
                    )}
                  </div>
                );
              })
            ) : (
              <small className="sidebar-empty">No areas yet</small>
            ),
          )}
          {groupEntry(
            'projects',
            'Projects',
            'projects',
            tree.standaloneProjects.length ? (
              projectEntries(tree.standaloneProjects)
            ) : (
              <small className="sidebar-empty">No independent projects</small>
            ),
          )}
          {tree.standaloneGoals.length > 0 &&
            groupEntry('goals', 'Goals', 'goals', tree.standaloneGoals.map(recordEntry))}
          {workspaceLinks.map(([id, label, icon]) => entry(id, label, icon))}
          {catalog?.partial && <small>Workspace list is partial.</small>}
          {catalog?.error && (
            <button className="nav-item" onClick={() => void catalog.refresh()}>
              <Icon name="more" />
              <span>Retry workspace list</span>
            </button>
          )}
        </div>
        <button
          className={'nav-item' + (more ? ' active' : '')}
          aria-label="More"
          title="More"
          aria-expanded={more}
          onClick={() => {
            setGroup(null);
            setMore((open) => !open);
          }}
        >
          <Icon name="more" />
          <span>More</span>
        </button>
        <AnimatedDisclosure open={more}>
          <div className="sidebar-more" aria-label="More navigation">
            {secondaryNavigation.map(([id, label, icon]) => (
              <button key={id} onClick={() => navigate(id)}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
            <AccentPicker />
            <a href="/admin">
              <Icon name="integrations" />
              Telegram settings
            </a>
          </div>
        </AnimatedDisclosure>
      </nav>
      {active !== 'home' && <SidebarDate />}
    </aside>
  );
}
