import React, { useContext, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { ArchiveRestore } from 'lucide-react';
import {
  CompletionContext,
  PendingContext,
  ActiveTaskWritesContext,
  SectionsContext,
} from '../../entities/task/contexts.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { EmptyState } from '../../shared/ui/EmptyState.jsx';
import { archiveKinds } from './archive-model.mjs';
import { kindLabels } from '../../shared/config/record-labels.mjs';

// Existing archived data remains recoverable even for retired navigation entries.
const legacyLabels = {
  WorkspacePage: 'Saved layouts',
  Collection: 'Tables',
  CollectionRecord: 'Rows',
};
const archiveLabel = (kind) => legacyLabels[kind] || kindLabels[kind] || kind;

function ArchivedTask({ task, onRestore }) {
  const pending = useContext(PendingContext).has(task.id);
  const activeWrite = useContext(ActiveTaskWritesContext).has(task.id);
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
          aria-busy={activeWrite || undefined}
          onClick={() => onRestore(task)}
        >
          <BusyContent busy={activeWrite}>
            <ArchiveRestore size={16} aria-hidden="true" /> Restore
          </BusyContent>
        </button>
      </div>
    </div>
  );
}

function ArchivedSection({ section }) {
  const { change, lifecyclePending } = useContext(SectionsContext);
  const busy = lifecyclePending?.has(section.id);
  const [error, setError] = useState('');
  async function restore() {
    if (busy) return;
    setError('');
    try {
      await change('restore', { record: section });
    } catch (caught) {
      setError(caught.code || caught.message || 'Could not restore section');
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
          aria-busy={busy || undefined}
          onClick={restore}
        >
          <BusyContent busy={busy}>
            <ArchiveRestore size={16} aria-hidden="true" /> Restore
          </BusyContent>
        </button>
      </div>
    </div>
  );
}

export function ArchivePage({
  tasks,
  sections = [],
  records = {},
  errors = {},
  partial,
  query,
  onRestore,
  onRestoreRecord,
  onRefresh,
}) {
  const [kind, setKind] = useState('');
  const other = archiveKinds
    .filter((item) => !['Task', 'Section'].includes(item) && (!kind || kind === item))
    .flatMap((item) => records[item] || [])
    .filter((record) => record.archived_at && matchesRecord(record, query))
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  const archived = tasks
    .filter((task) => (!kind || kind === 'Task') && task.archived_at && matchesRecord(task, query))
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  const archivedSections = sections
    .filter(
      (section) =>
        (!kind || kind === 'Section') && section.archived_at && matchesRecord(section, query),
    )
    .sort((a, b) => b.archived_at.localeCompare(a.archived_at));
  return (
    <section className="archive-page browse-list history-list" aria-label="Archived records">
      <label className="field-label">
        Record type
        <select
          aria-label="Record type"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">All record types</option>
          {archiveKinds
            .filter((item) => !legacyLabels[item] || records[item]?.length)
            .map((item) => (
              <option key={item} value={item}>
                {archiveLabel(item)}
              </option>
            ))}
        </select>
      </label>
      {partial && <p className="warning">Some archived records are missing from this view.</p>}
      {Object.keys(errors).length > 0 && (
        <div className="warning" role="status">
          Could not load: {Object.keys(errors).map(archiveLabel).join(', ')}.
          <button type="button" className="ghost-button" onClick={onRefresh}>
            Retry archive
          </button>
        </div>
      )}
      <div className="browse-card">
        {archivedSections.map((section) => (
          <ArchivedSection key={section.id} section={section} />
        ))}
        {archived.map((task) => (
          <ArchivedTask key={task.id} task={task} onRestore={onRestore} />
        ))}
        {other.map((record) => (
          <div className="task task-row archive-record" key={record.id} data-record-id={record.id}>
            <div className="task-row-inner">
              <div className="task-row-content">
                <span className="task-row-title">{record.title}</span>
                <div className="task-row-meta">
                  {archiveLabel(record.kind)} ·{' '}
                  {['JournalEntry', 'NoteFolder'].includes(record.kind) &&
                    record.data?.folder &&
                    record.data.folder + ' · '}
                  {new Date(record.archived_at).toLocaleDateString()}
                </div>
              </div>
              <button
                type="button"
                className="ghost-button"
                aria-label={'Restore ' + record.title}
                onClick={() => onRestoreRecord(record)}
              >
                <ArchiveRestore size={16} aria-hidden="true" /> Restore
              </button>
            </div>
          </div>
        ))}
      </div>
      {!archived.length && !archivedSections.length && !other.length && (
        <EmptyState
          title={
            partial || Object.keys(errors).length
              ? 'No matching loaded records'
              : query || kind
                ? 'No matching records'
                : 'Archive is empty'
          }
          detail="Restore records here. Related records are not automatically archived or restored."
        />
      )}
    </section>
  );
}
