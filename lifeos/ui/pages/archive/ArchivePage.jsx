import React, { useContext, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { ArchiveRestore, ListFilter } from 'lucide-react';
import { ChoiceParameter } from '../../features/record-editor/Parameters.jsx';
import {
  CompletionContext,
  PendingContext,
  ActiveTaskWritesContext,
  SectionsContext,
} from '../../entities/task/contexts.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { clockLabel } from '../../shared/lib/planning-dates.mjs';
import { HistoryList } from '../../shared/ui/HistoryList.jsx';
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

function RestoreButton({ label, busy, disabled, onRestore }) {
  return (
    <button
      type="button"
      className="ghost-button archive-restore"
      aria-label={label}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={onRestore}
    >
      <BusyContent busy={busy}>
        <ArchiveRestore size={16} aria-hidden="true" /> Restore
      </BusyContent>
    </button>
  );
}

function ArchiveRow({ record, className = 'archive-record', phase, error, ...restore }) {
  const folder = ['JournalEntry', 'NoteFolder'].includes(record.kind) && record.data?.folder;
  const name = record.kind === 'Section' ? 'section ' + record.title : record.title;
  return (
    <div
      className={'task task-row ' + className + (phase ? ' is-' + phase : '')}
      data-completion-phase={phase}
      data-record-id={record.id}
    >
      <div className="task-row-inner">
        <div className="task-row-content">
          <span className="task-row-title">{record.title}</span>
          <div className="task-row-meta">
            <span>
              {archiveLabel(record.kind).replace(/s$/, '')}
              {folder && ' · ' + folder}
              {' · '}
              <time dateTime={record.archived_at}>{clockLabel(record.archived_at)}</time>
            </span>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <RestoreButton label={'Restore ' + name} {...restore} />
      </div>
    </div>
  );
}

function ArchivedTask({ task, onRestore }) {
  const pending = useContext(PendingContext).has(task.id);
  const activeWrite = useContext(ActiveTaskWritesContext).has(task.id);
  const phase = useContext(CompletionContext).get(task.id);
  return (
    <ArchiveRow
      className="archive-task"
      record={task}
      phase={phase}
      disabled={pending}
      busy={activeWrite}
      onRestore={() => onRestore(task)}
    />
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
    <ArchiveRow
      className="archive-section"
      record={section}
      busy={busy}
      error={error}
      onRestore={restore}
    />
  );
}

export function ArchivePage({
  records = {},
  errors = {},
  partial,
  query,
  onRestore,
  onRestoreRecord,
  onRefresh,
}) {
  const [kind, setKind] = useState('');
  const available = archiveKinds.filter(
    (item) => item === kind || records[item]?.some((record) => record.archived_at),
  );
  const archived = available
    .filter((item) => !kind || item === kind)
    .flatMap((item) => records[item] || [])
    .filter((record) => record.archived_at && matchesRecord(record, query));
  return (
    <section className="archive-page" aria-label="Archived records">
      {(available.length > 1 || kind) && (
        <div className="parameter-strip" data-filtered={Boolean(kind)}>
          <ChoiceParameter icon={ListFilter} label="All types">
            <select
              aria-label="Record type"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="">All record types</option>
              {available.map((item) => (
                <option key={item} value={item}>
                  {archiveLabel(item)}
                </option>
              ))}
            </select>
          </ChoiceParameter>
        </div>
      )}
      {partial && <p className="warning">Some archived records are missing from this view.</p>}
      {Object.keys(errors).length > 0 && (
        <div className="warning" role="status">
          Could not load: {Object.keys(errors).map(archiveLabel).join(', ')}.
          <button type="button" className="ghost-button" onClick={onRefresh}>
            Retry archive
          </button>
        </div>
      )}
      {archived.length ? (
        <HistoryList records={archived} timestampOf={(record) => record.archived_at}>
          {(record) => {
            if (record.kind === 'Section')
              return <ArchivedSection key={record.id} section={record} />;
            if (record.kind === 'Task')
              return <ArchivedTask key={record.id} task={record} onRestore={onRestore} />;
            return (
              <ArchiveRow
                key={record.id}
                record={record}
                onRestore={() => onRestoreRecord(record)}
              />
            );
          }}
        </HistoryList>
      ) : (
        <EmptyState
          title={
            partial || Object.keys(errors).length
              ? 'No matching loaded records'
              : query || kind
                ? 'No matching records'
                : 'Archive is empty'
          }
          detail={
            query || kind
              ? 'Try another search or record type.'
              : 'Archived items will appear here.'
          }
        />
      )}
    </section>
  );
}
