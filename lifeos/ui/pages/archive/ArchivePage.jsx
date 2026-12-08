import React, { useContext } from 'react';
import { ArchiveRestore } from 'lucide-react';
import { CompletionContext, PendingContext } from '../../entities/task/contexts.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { EmptyState } from '../../shared/ui/EmptyState.jsx';

function ArchivedTask({ task, onRestore }) {
  const pending = useContext(PendingContext).has(task.id);
  const phase = useContext(CompletionContext).get(task.id);
  return (
    <div
      className={'task task-row archive-task' + (phase ? ' is-' + phase : '')}
      data-completion-phase={phase}
    >
      <div className="task-row-inner">
        <div className="task-row-content">
          <span className="task-row-title">{task.title}</span>
          <div className="task-row-meta">{new Date(task.archived_at).toLocaleDateString()}</div>
        </div>
        <button
          type="button"
          className="ghost-button"
          aria-label={'Restore ' + task.title}
          disabled={pending}
          onClick={() => onRestore(task)}
        >
          <ArchiveRestore size={16} aria-hidden="true" /> Restore
        </button>
      </div>
    </div>
  );
}

export function ArchivePage({ tasks, partial, query, onRestore }) {
  const archived = tasks
    .filter((task) => task.archived_at && matchesRecord(task, query))
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  return (
    <section className="archive-page" aria-label="Archived tasks">
      {partial && <p className="warning">Only the first 250 archived tasks are shown.</p>}
      {archived.length ? (
        archived.map((task) => <ArchivedTask key={task.id} task={task} onRestore={onRestore} />)
      ) : (
        <EmptyState
          title={query ? 'No matching tasks' : 'Archive is empty'}
          detail="Archived tasks can be restored here."
        />
      )}
    </section>
  );
}
