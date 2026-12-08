import React, { useContext, useRef, useState } from 'react';
import { ArchiveRestore } from 'lucide-react';
import {
  CompletionContext,
  PendingContext,
  SectionsContext,
} from '../../entities/task/contexts.mjs';
import { isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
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

function ArchivedSection({ section }) {
  const { change } = useContext(SectionsContext);
  const request = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function restore() {
    if (busy) return;
    request.current ||= { record: section, mutation_key: mutationKey() };
    setBusy(true);
    setError('');
    try {
      await change('restore', request.current);
      request.current = null;
    } catch (caught) {
      if (!isUnknownOutcome(caught)) request.current = null;
      setError(
        isUnknownOutcome(caught)
          ? 'Result unknown. Retry the original request.'
          : caught.code || caught.message || 'Could not restore section',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="task task-row archive-section">
      <div className="task-row-inner">
        <div className="task-row-content">
          <span className="task-row-title">{section.title}</span>
          <div className="task-row-meta">
            Section · {new Date(section.archived_at).toLocaleDateString()}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <button
          type="button"
          className="ghost-button"
          aria-label={'Restore section ' + section.title}
          disabled={busy}
          onClick={restore}
        >
          <ArchiveRestore size={16} aria-hidden="true" />{' '}
          {error && request.current ? 'Retry request' : 'Restore'}
        </button>
      </div>
    </div>
  );
}

export function ArchivePage({ tasks, sections = [], partial, query, onRestore }) {
  const archived = tasks
    .filter((task) => task.archived_at && matchesRecord(task, query))
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  const archivedSections = sections
    .filter((section) => section.archived_at && matchesRecord(section, query))
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  return (
    <section className="archive-page" aria-label="Archived tasks and sections">
      {partial && <p className="warning">Archived results are partial (up to 250 per kind).</p>}
      {archivedSections.map((section) => (
        <ArchivedSection key={section.id} section={section} />
      ))}
      {archived.length ? (
        archived.map((task) => <ArchivedTask key={task.id} task={task} onRestore={onRestore} />)
      ) : !archivedSections.length ? (
        <EmptyState
          title={query ? 'No matching records' : 'Archive is empty'}
          detail="Archived tasks and sections can be restored here."
        />
      ) : null}
    </section>
  );
}
