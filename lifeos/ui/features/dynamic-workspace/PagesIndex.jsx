import React from 'react';
import { LayoutDashboard, Plus } from 'lucide-react';

export function PagesIndex({ records, partial, onOpen, onAdd }) {
  const pages = [...(records.WorkspacePage || [])].sort((a, b) => a.title.localeCompare(b.title));
  return (
    <section className="pages-index">
      <div className="planning-toolbar">
        <div>
          <h2 className="planning-title">Your dashboards</h2>
          <p className="planning-caption">Pages built from your workspace records.</p>
        </div>
        <button className="add" onClick={() => onAdd('WorkspacePage')}>
          <Plus size={16} aria-hidden="true" /> New page
        </button>
      </div>
      {partial.WorkspacePage && <p className="warning">Only the first 250 pages are shown.</p>}
      {!pages.length && (
        <p className="planning-empty">Create a blank page or start from a template.</p>
      )}
      {pages.map((page) => (
        <button
          className="dashboard-index-row"
          key={page.id}
          onClick={() => onOpen('WorkspacePage', page)}
        >
          <LayoutDashboard size={20} aria-hidden="true" />
          <span>
            <strong>{page.title}</strong>
            <small>
              {page.data.layout.length} blocks{page.data.show_on_home ? ' · Overview' : ''}
            </small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
    </section>
  );
}
