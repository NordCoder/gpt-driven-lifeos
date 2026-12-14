import React, { useContext, useState } from 'react';
import { Pencil, Save, Star, Trash2 } from 'lucide-react';
import { Button } from '../../shared/ui/Button.jsx';
import { FilterPreferences } from './useFilterPreferences.mjs';
import { filterSettingsEqual } from './saved-filters.mjs';

export function SavedFilters() {
  const preferences = useContext(FilterPreferences);
  const [name, setName] = useState('');
  const [rename, setRename] = useState(null);
  if (!preferences) return null;
  const {
    filters,
    settings,
    activeFilterId,
    onSave,
    onApply,
    onToggle,
    onRemove,
    onRename,
    onUpdate,
  } = preferences;
  return (
    <section className="saved-filters" aria-label="Saved filters">
      <form
        className="saved-filter-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (onSave(name)) setName('');
        }}
      >
        <input
          aria-label="Filter name"
          placeholder="Name this filter"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!name.trim() || filters.length >= 40}>
          Save filter
        </Button>
      </form>
      {filters.length > 0 && (
        <div className="saved-filter-list">
          {filters.map((filter) => (
            <div className="saved-filter-entry" key={filter.id}>
              {rename?.id === filter.id ? (
                <form
                  className="saved-filter-form"
                  title="Rename filter"
                  aria-label={'Rename filter ' + filter.name}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (onRename(filter.id, rename.name)) setRename(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && !event.nativeEvent?.isComposing) {
                      event.stopPropagation();
                      setRename(null);
                    }
                  }}
                >
                  <input
                    autoFocus
                    aria-label="New filter name"
                    maxLength={80}
                    value={rename.name}
                    onChange={(event) => setRename({ ...rename, name: event.target.value })}
                  />
                  <Button type="submit" variant="secondary" disabled={!rename.name.trim()}>
                    Save name
                  </Button>
                  <Button variant="ghost" onClick={() => setRename(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <Button variant="ghost" title={filter.name} onClick={() => onApply(filter)}>
                    <span>{filter.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={'Rename filter ' + filter.name}
                    onClick={() => setRename({ id: filter.id, name: filter.name })}
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </Button>
                </>
              )}
              {activeFilterId === filter.id && !filterSettingsEqual(filter.settings, settings) && (
                <Button
                  variant="ghost"
                  title="Update criteria"
                  aria-label={'Update criteria for ' + filter.name}
                  onClick={() => onUpdate(filter.id)}
                >
                  <Save size={16} aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="ghost"
                title={filter.favorite ? 'Unpin' : 'Pin'}
                aria-pressed={filter.favorite}
                aria-label={(filter.favorite ? 'Unpin ' : 'Pin ') + filter.name}
                onClick={() => onToggle(filter.id)}
              >
                <Star
                  size={16}
                  fill={filter.favorite ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </Button>
              <Button
                variant="ghost"
                title="Remove filter"
                aria-label={'Remove filter ' + filter.name}
                onClick={() => {
                  if (onRemove(filter.id) && rename?.id === filter.id) setRename(null);
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      )}
      {(filters.length > 0 || name) && (
        <p className="planning-caption">Saved on this browser only. Record data is not copied.</p>
      )}
    </section>
  );
}
