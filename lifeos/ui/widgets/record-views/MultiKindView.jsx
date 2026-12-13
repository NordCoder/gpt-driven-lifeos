import React from 'react';
import { DirectoryList } from './DirectoryList.jsx';
import { kindLabels } from '../../shared/config/record-labels.mjs';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { Plus } from 'lucide-react';

export function MultiKindView({ kinds, records, onOpen, onAdd, query = '', title, partial }) {
  const incomplete = kinds.some((kind) => partial?.[kind]);
  const rows = kinds
    .flatMap((kind) => (records[kind] || []).map((record) => ({ ...record, kind })))
    .filter(
      (record) =>
        record.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
        Object.values(record.data || {}).some((value) =>
          String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        ),
    );
  return (
    <DirectoryList title={title} items={rows} onOpen={onOpen} partial={incomplete}>
      {onAdd && (
        <ActionMenu
          label={'Add to ' + title}
          variant="system"
          actions={kinds.map((kind) => ({
            label: 'New ' + kindLabels[kind].replace(/s$/, '').toLowerCase(),
            icon: Plus,
            onSelect: () => onAdd(kind),
          }))}
        />
      )}
    </DirectoryList>
  );
}
