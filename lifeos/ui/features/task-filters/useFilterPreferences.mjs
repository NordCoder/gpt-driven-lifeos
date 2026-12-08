import { createContext, useState } from 'react';
import { mutationKey } from '../../shared/api/client.mjs';
import {
  defaultFilter,
  filterNameError,
  normalizeFilter,
  readSavedFilters,
  writeSavedFilters,
  updateSavedFilterCriteria,
} from './saved-filters.mjs';

export const FilterPreferences = createContext(null);

export function useFilterPreferences({ onNavigate, onNotice }) {
  const [filters, setFilters] = useState(readSavedFilters);
  const [settings, onSettings] = useState(defaultFilter);
  const [activeFilterId, setActiveFilterId] = useState(null);
  const store = (next) => {
    if (!writeSavedFilters(next)) {
      onNotice('Filters could not be saved to browser storage. Nothing was changed.');
      return false;
    }
    setFilters(next);
    return true;
  };
  const validName = (name, id) => {
    const error = filterNameError(filters, name, id);
    if (error) onNotice(error);
    return !error;
  };
  return {
    filters,
    settings,
    activeFilterId,
    onSettings,
    onApply: (filter) => {
      onSettings(normalizeFilter(filter.settings));
      setActiveFilterId(filter.id);
      onNavigate();
    },
    onSave: (name) => {
      if (filters.length >= 40 || !validName(name)) return false;
      const id = mutationKey();
      const saved = store([
        ...filters,
        {
          id,
          name: name.trim(),
          settings: normalizeFilter(settings),
          favorite: false,
        },
      ]);
      if (saved) setActiveFilterId(id);
      return saved;
    },
    onUpdate: (id) =>
      id === activeFilterId && store(updateSavedFilterCriteria(filters, id, settings)),
    onRename: (id, name) => {
      if (!validName(name, id)) return false;
      return store(
        filters.map((filter) => (filter.id === id ? { ...filter, name: name.trim() } : filter)),
      );
    },
    onToggle: (id) =>
      store(
        filters.map((filter) =>
          filter.id === id ? { ...filter, favorite: !filter.favorite } : filter,
        ),
      ),
    onRemove: (id) => {
      const removed = store(filters.filter((filter) => filter.id !== id));
      if (removed && activeFilterId === id) setActiveFilterId(null);
      return removed;
    },
  };
}
