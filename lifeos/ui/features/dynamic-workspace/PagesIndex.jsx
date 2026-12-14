import React from 'react';
import { DirectoryList } from '../../widgets/record-views/DirectoryList.jsx';

export function PagesIndex({ records, partial, onOpen, onAdd }) {
  const pages = [...(records.WorkspacePage || [])].sort((a, b) => a.title.localeCompare(b.title));
  return (
    <div className="pages-index">
      <DirectoryList
        kind="WorkspacePage"
        title="Dashboards"
        items={pages}
        partial={partial.WorkspacePage}
        onOpen={onOpen}
        onAdd={onAdd}
        emptyMessage="Create a blank page or start from a template."
      />
    </div>
  );
}
