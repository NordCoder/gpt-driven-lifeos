import React, { useContext, useState } from 'react';
import { Button } from '../../shared/ui/Button.jsx';
import { FilterPreferences } from './useFilterPreferences.mjs';

export function SavedFilters() {
  const preferences = useContext(FilterPreferences);
  const [name, setName] = useState('');
  if (!preferences) return null;
  const { filters, onSave, onApply, onToggle, onRemove } = preferences;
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
              <Button variant="ghost" onClick={() => onApply(filter)}>
                {filter.name}
              </Button>
              <Button
                variant="ghost"
                aria-pressed={filter.favorite}
                aria-label={(filter.favorite ? 'Unpin ' : 'Pin ') + filter.name}
                onClick={() => onToggle(filter.id)}
              >
                {filter.favorite ? 'Unpin' : 'Pin'}
              </Button>
              <Button
                variant="ghost"
                aria-label={'Remove filter ' + filter.name}
                onClick={() => onRemove(filter.id)}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
      <p className="planning-caption">Saved on this browser only. Record data is not copied.</p>
    </section>
  );
}
