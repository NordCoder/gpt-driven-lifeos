import React, { useEffect, useRef, useState } from 'react';
import {
  buildNavigationCatalog,
  recordRoute,
  recordIcon,
} from '../../features/workspace-navigation/catalog.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { mobileNavigation, primaryNavigation, secondaryNavigation } from '../navigation.mjs';

export function MobileNavigation({ active, catalog, onNavigate, onAdd }) {
  const { favorites } = buildNavigationCatalog(catalog?.records);
  const [browse, setBrowse] = useState(false);
  const browseButton = useRef(null);
  const browsePanel = useRef(null);

  useEffect(() => {
    if (!browse) return;
    browsePanel.current?.querySelector('button')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setBrowse(false);
        browseButton.current?.focus();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [browse]);

  const navigate = (id) => {
    setBrowse(false);
    if (browse) browseButton.current?.focus();
    onNavigate(id);
  };

  return (
    <>
      {browse && (
        <nav
          ref={browsePanel}
          className="mobile-browse"
          id="mobile-browse"
          aria-label="Browse workspace"
        >
          {[...primaryNavigation, ...secondaryNavigation, ['finance', 'Finance', 'finance']].map(
            ([id, label, icon]) => (
              <button
                key={id}
                aria-current={active === id ? 'page' : undefined}
                onClick={() => navigate(id)}
              >
                <Icon name={icon} />
                {label}
              </button>
            ),
          )}
          {favorites.map((record) => (
            <button key={record.id} onClick={() => navigate(recordRoute(record))}>
              <Icon name={recordIcon(record)} />
              {record.title}
            </button>
          ))}
          <a href="/admin">
            <Icon name="integrations" />
            Telegram settings
          </a>
        </nav>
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
          ref={browseButton}
          className={browse ? 'active' : ''}
          aria-expanded={browse}
          aria-controls={browse ? 'mobile-browse' : undefined}
          onClick={() => setBrowse((open) => !open)}
        >
          <Icon name="more" />
          <small>Browse</small>
        </button>
        <button
          className="mobile-add"
          aria-label="Add record"
          onClick={() => {
            setBrowse(false);
            onAdd();
          }}
        >
          <Icon name="plus" />
        </button>
      </nav>
    </>
  );
}
