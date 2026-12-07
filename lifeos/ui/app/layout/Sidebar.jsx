import React, { useState } from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { primaryNavigation, secondaryNavigation } from '../navigation.mjs';
import { SidebarDate } from './SidebarDate.jsx';

export function Sidebar({ active, onNavigate }) {
  const [more, setMore] = useState(false);

  return (
    <aside className="sidebar">
      <div className="brand">
        <strong>LifeOS</strong>
      </div>
      <nav aria-label="Workspace">
        {primaryNavigation.map(([id, label, icon]) => (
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
        ))}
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
            {secondaryNavigation.map(([id, label, icon]) => (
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
            ))}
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
