import React, { useState } from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { primaryNavigation, secondaryNavigation } from '../navigation.mjs';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { SidebarDate } from './SidebarDate.jsx';

export function Sidebar({ active, catalog, onNavigate, onAddTask }) {
  const [more, setMore] = useState(false);
  const [expanded, setExpanded] = useState({});
  const tree = buildNavigationCatalog(catalog?.records);
  const entry = (id, label, icon) => (
    <button
      key={id}
      aria-label={label}
      title={label}
      className={active === id ? 'nav-item active' : 'nav-item'}
      aria-current={active === id ? 'page' : undefined}
      onClick={() => onNavigate(id)}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
  const recordEntry = (record) => entry(recordRoute(record), record.title, recordIcon(record));

  return (
    <aside className="sidebar">
      <div className="brand">
        <strong>LifeOS</strong>
      </div>
      <nav aria-label="Workspace">
        <button className="nav-item sidebar-add-task" aria-label="Add task" onClick={onAddTask}>
          <Icon name="plus" />
          <span>Add task</span>
        </button>
        {primaryNavigation.slice(0, 6).map(([id, label, icon]) => entry(id, label, icon))}
        <div className="sidebar-group">
          <div className="side-label">Favorites</div>
          {tree.favorites.length ? (
            tree.favorites.map(recordEntry)
          ) : (
            <small>No favorites yet</small>
          )}
        </div>
        <div className="sidebar-group">
          <div className="side-label">Workspace</div>
          {primaryNavigation.slice(6).map(([id, label, icon]) => entry(id, label, icon))}
          {tree.areas.map((area) => {
            const open =
              expanded[area.id] ??
              [area, ...area.goals, ...area.projects].some(
                (record) => active === recordRoute(record),
              );
            return (
              <div className="sidebar-tree" key={area.id}>
                <div className="sidebar-tree-heading">
                  <button
                    className="sidebar-tree-toggle"
                    aria-label={`${open ? 'Collapse' : 'Expand'} ${area.title}`}
                    aria-expanded={open}
                    onClick={() => setExpanded((previous) => ({ ...previous, [area.id]: !open }))}
                  >
                    {open ? '⌄' : '›'}
                  </button>
                  {recordEntry(area)}
                </div>
                {open && (
                  <div className="sidebar-tree-children">
                    {area.goals.map(recordEntry)}
                    {area.projects.map(recordEntry)}
                  </div>
                )}
              </div>
            );
          })}
          {tree.standaloneProjects.map(recordEntry)}
          {tree.pages.filter((page) => !page.data?.favorite).map(recordEntry)}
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
          onClick={() => setMore((open) => !open)}
        >
          <Icon name="more" />
          <span>More</span>
        </button>
        {more && (
          <div className="sidebar-more" aria-label="More navigation">
            {[...secondaryNavigation, ['finance', 'Finance', 'finance']].map(
              ([id, label, icon]) => (
                <button
                  key={id}
                  onClick={() => {
                    setMore(false);
                    onNavigate(id);
                  }}
                >
                  <Icon name={icon} />
                  {label}
                </button>
              ),
            )}
            <a href="/admin">
              <Icon name="integrations" />
              Telegram settings
            </a>
          </div>
        )}
      </nav>
      <SidebarDate />
    </aside>
  );
}
