import { createContext } from 'react';

export const PendingContext = createContext(new Set());
// Pending also includes locked, unconfirmed requests; only active writes spin.
export const ActiveTaskWritesContext = createContext(new Set());
export const CompletionContext = createContext(new Map());
export const SectionsContext = createContext({
  sections: [],
  scope: { scope_type: 'global' },
  change: () => {},
});

export const InlineTaskContext = createContext(null);

export const ArchiveContext = createContext(null);
