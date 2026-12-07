import { createContext, useState } from 'react';
import { mutationKey } from '../../shared/api/client.mjs';
import {
  defaultFilter,
  normalizeFilter,
  readSavedFilters,
  writeSavedFilters,
} from './saved-filters.mjs';

export const FilterPreferences = createContext(null);

export function useFilterPreferences({ onNavigate, onNotice }) {
  const [filters, setFilters] = useState(readSavedFilters);
  const [settings, onSettings] = useState(defaultFilter);
  const store = (next) => {
    setFilters(next);
    if (!writeSavedFilters(next)) onNotice('Filters could not be saved to browser storage.');
  };
  return {
    filters,
    settings,
    onSettings,
    onApply: (filter) => {
      onSettings(normalizeFilter(filter.settings));
      onNavigate();
    },
    onSave: (name) => {
      if (filters.length >= 40 || !name.trim()) return false;
      store([
        ...filters,
        {
          id: mutationKey(),
          name: name.trim(),
          settings: normalizeFilter(settings),
          favorite: false,
        },
      ]);
      return true;
    },
    onToggle: (id) =>
      store(
        filters.map((filter) =>
          filter.id === id ? { ...filter, favorite: !filter.favorite } : filter,
        ),
      ),
    onRemove: (id) => store(filters.filter((filter) => filter.id !== id)),
  };
}
