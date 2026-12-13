import React, { useState } from 'react';
import { DirectoryList } from './DirectoryList.jsx';
export function RecordTableView({ kind, records, onOpen, onAdd, query = '', title, partial }) {
  const [filter, setFilter] = useState('all');
  const all = (records[kind] || []).filter(
    (record) => kind !== 'Capture' || record.data.status !== 'processed',
  );
  const normalized = query.toLocaleLowerCase();
  const filtered = all.filter((record) => {
    const matches =
      record.title.toLocaleLowerCase().includes(normalized) ||
      Object.values(record.data || {}).some((value) =>
        String(value).toLocaleLowerCase().includes(normalized),
      );
    const status = filter === 'all' || record.data?.status === filter;
    return matches && status;
  });
  const statuses = [...new Set(all.map((record) => record.data?.status).filter(Boolean))];
  return (
    <DirectoryList
      key={kind}
      kind={kind}
      title={title}
      items={filtered}
      statuses={statuses}
      filter={filter}
      setFilter={setFilter}
      onOpen={onOpen}
      onAdd={onAdd}
      partial={partial?.[kind]}
    />
  );
}
