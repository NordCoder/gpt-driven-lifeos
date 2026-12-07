import { createContext } from 'react';

export const PendingContext = createContext(new Set());
export const SectionsContext = createContext({
  sections: [],
  scope: { scope_type: 'global' },
  change: () => {},
});
