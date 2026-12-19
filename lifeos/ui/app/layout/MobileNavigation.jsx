import React from 'react';
import { useSegmentPan } from '../../shared/ui/useSegmentPan.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { mobileNavigation } from '../navigation.mjs';
import { projectNavigationPath } from '../../features/workspace-navigation/project-tree.mjs';
import { readExpandedAreas, writeExpandedAreas } from './sidebar-preference.mjs';
import { writeBrowseGroup } from '../../pages/browse/browse-preferences.mjs';

export function MobileNavigation({ active, catalog, onNavigate }) {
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
  const select = (id) => (id === 'browse' ? openBrowse() : onNavigate(id));
  const { rail, preview, handlers } = useSegmentPan(mobileNavigation, active, select);
  const selected = mobileNavigation.findIndex(([id]) => id === active);
  const position = selected < 0 ? mobileNavigation.length - 1 : selected;
  return (
    <nav
      ref={rail}
      className="mobile-nav"
      aria-label="Primary navigation"
      data-position={position}
      data-preview={preview}
      {...handlers}
    >
      {mobileNavigation.map(([id, label, icon], index) => (
        <button
          key={id}
          type="button"
          className={index === (preview ?? position) ? 'active' : ''}
          aria-current={active === id ? 'page' : index === position ? 'location' : undefined}
          onClick={() => select(id)}
        >
          <Icon name={icon} />
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}
