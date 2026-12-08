import { createContext } from 'react';

export const PendingContext = createContext(new Set());
export const CompletionContext = createContext(new Map());
export const SectionsContext = createContext({
  sections: [],
  scope: { scope_type: 'global' },
  change: () => {},
});

export const InlineTaskContext = createContext(null);

export const ArchiveContext = createContext(null);
