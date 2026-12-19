import React, { useLayoutEffect, useRef, useState } from 'react';
import { usePagePan } from '../../shared/ui/usePagePan.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { mobileNavigation } from '../navigation.mjs';
import { projectNavigationPath } from '../../features/workspace-navigation/project-tree.mjs';
import { readExpandedAreas, writeExpandedAreas } from './sidebar-preference.mjs';
import { writeBrowseGroup } from '../../pages/browse/browse-preferences.mjs';

// The rail has equal-width cells. Track the finger between cells without
// changing the page, aria-current or history until the user lets go.
function tabAt(rail, { x, y }) {
  const box = rail.getBoundingClientRect();
  const inset = rail.firstElementChild.offsetLeft;
  if (x < box.left || x > box.right || y < box.top || y > box.bottom || !box.width) return null;
  const cell = (box.width - 2 * inset) / mobileNavigation.length;
  return Math.max(0, Math.min(mobileNavigation.length - 1, (x - box.left - inset) / cell - 0.5));
}

function useTabPan(active, select) {
  const rail = useRef(null);
  const [preview, setPreview] = useState(null);
  useLayoutEffect(() => setPreview(null), [active]);
  const handlers = usePagePan({
    identity: active,
    enabled: true,
    scrollRoot: rail,
    canStart: (event) => event.clientX >= 20 && event.clientX <= window.innerWidth - 20,
    onMove(point) {
      const index = tabAt(rail.current, point);
      if (index !== null) rail.current.style.setProperty('--tab-track', String(index));
      setPreview(index === null ? null : Math.round(index));
    },
    onRelease(point) {
      const index = tabAt(rail.current, point);
      setPreview(null);
      if (index === null) return;
      const [id] = mobileNavigation[Math.round(index)];
      if (id !== active) select(id);
    },
    onCancel: () => setPreview(null),
  });
  return { rail, preview, handlers };
}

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
  const { rail, preview, handlers } = useTabPan(active, select);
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
