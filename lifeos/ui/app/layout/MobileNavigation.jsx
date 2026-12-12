import React from 'react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { NativeActionMenu, usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import { createRecordOptions } from '../../features/record-editor/AddMenu.jsx';
import { mobileNavigation } from '../navigation.mjs';

export function MobileNavigation({ active, onNavigate, onAdd, onCreateKind }) {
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
        onClick={() => onNavigate('browse')}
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
