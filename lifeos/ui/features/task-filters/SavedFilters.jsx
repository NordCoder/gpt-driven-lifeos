import React, { useContext, useState } from 'react';
import { Pencil, Save, Star, Trash2, X } from 'lucide-react';
import { Button } from '../../shared/ui/Button.jsx';
import { FilterPreferences } from './useFilterPreferences.mjs';
import { filterSettingsEqual } from './saved-filters.mjs';
import styles from './SavedFilters.module.css';

function FilterNameForm({ filter, onSubmit, onClose }) {
  const [name, setName] = useState(filter?.name || '');
  return (
    <form
      className={'saved-filter-form ' + styles.form}
      aria-label={filter ? 'Rename filter ' + filter.name : 'Save current filter'}
      onSubmit={(event) => {
        event.preventDefault();
        if (onSubmit(name)) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent?.isComposing) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        autoFocus
        aria-label={filter ? 'New filter name' : 'Filter name'}
        placeholder="Name this filter"
        maxLength={80}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Button variant="ghost" aria-label="Cancel" title="Cancel" onClick={onClose}>
        <X size={17} aria-hidden="true" />
      </Button>
      <Button type="submit" disabled={!name.trim()}>
        {filter ? 'Save name' : 'Save filter'}
      </Button>
    </form>
  );
}

export function SavedFilters({ editor, onEdit, onClose }) {
  const preferences = useContext(FilterPreferences);
  const creating = editor?.mode === 'create';
  const rename = editor?.id;
  if (!preferences || (!creating && !preferences.filters.length)) return null;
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
    <section className={styles.saved} aria-label="Saved filters">
      {creating &&
        (filters.length >= 40 ? (
          <p role="status" className="planning-caption">
            Remove a filter to save another. This browser can store 40 filters.
          </p>
        ) : (
          <FilterNameForm onSubmit={onSave} onClose={onClose} />
        ))}
      {filters.length > 0 && (
        <div className={styles.list}>
          {filters.map((filter) => (
            <div className={styles.entry} key={filter.id}>
              {rename === filter.id ? (
                <FilterNameForm
                  filter={filter}
                  onSubmit={(name) => onRename(filter.id, name)}
                  onClose={onClose}
                />
              ) : (
                <>
                  <Button
                    variant="ghost"
                    title={filter.name}
                    aria-pressed={
                      activeFilterId === filter.id && filterSettingsEqual(filter.settings, settings)
                    }
                    onClick={() => onApply(filter)}
                  >
                    <span>{filter.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={'Rename filter ' + filter.name}
                    onClick={() => onEdit(filter.id)}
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
                  if (onRemove(filter.id) && rename === filter.id) onClose();
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      )}
      <p className="planning-caption">Saved on this browser only. Record data is not copied.</p>
    </section>
  );
}
