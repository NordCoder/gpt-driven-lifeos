import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { NativeActionMenu, usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { createRecordOptions } from '../../features/record-editor/AddMenu.jsx';
import { mobileNavigation } from '../navigation.mjs';
import { projectNavigationPath } from '../../features/workspace-navigation/project-tree.mjs';
import { readExpandedAreas, writeExpandedAreas } from './sidebar-preference.mjs';
import { writeBrowseGroup } from '../../pages/browse/browse-preferences.mjs';

export function MobileNavigation({ active, catalog, onNavigate, onAdd, onCreateKind }) {
  const openBrowse = () => {
    // Preserve the old Browse entry behavior: when returning from a nested
    // project, reveal its parent chain in the appropriate navigation group.
    // Ordinary tab switches continue to honor the saved group preferences.
    const path =
      catalog?.tree && active.startsWith('project:')
        ? projectNavigationPath(catalog.tree, active.slice(8))
        : null;
    if (path && path.ancestors.length > (path.group === 'areas' ? 1 : 0)) {
      writeExpandedAreas({
        ...readExpandedAreas(),
        ...Object.fromEntries(path.ancestors.map((id) => [id, true])),
      });
      writeBrowseGroup(path.group, true);
    }
    onNavigate('browse');
  };
  const nativeCreate = Boolean(onCreateKind && usesNativeActionMenu());
  const createActions = createRecordOptions.map(([kind, title]) => ({
    label: title,
    onSelect: () => onCreateKind(kind),
  }));
  return (
    <nav className="mobile-nav" aria-label="Primary navigation">
      {mobileNavigation.map(([id, label, icon]) => (
        <button
          key={id}
          type="button"
          className={active === id ? 'active' : ''}
          aria-current={active === id ? 'page' : undefined}
          onClick={() => onNavigate(id)}
        >
          <Icon name={icon} />
          <small>{label}</small>
        </button>
      ))}
      <button
        type="button"
        className={!mobileNavigation.some(([id]) => id === active) ? 'active' : ''}
        aria-current={active === 'browse' ? 'page' : undefined}
        onClick={openBrowse}
      >
        <Icon name="more" />
        <small>Browse</small>
      </button>
      {nativeCreate ? (
        <NativeActionMenu
          className="mobile-add"
          label="Add record"
          triggerIcon={<Icon name="plus" />}
          actions={createActions}
        />
      ) : (
        <button
          type="button"
          className="mobile-add"
          aria-label="Add record"
          title="Add record"
          onClick={onAdd}
        >
          <Icon name="plus" />
        </button>
      )}
    </nav>
  );
}
