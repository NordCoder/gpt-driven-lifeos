import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Ellipsis,
  Flag,
  FolderKanban,
  GitBranch,
  ListTree,
  Plus,
  Repeat2,
  Tags,
  X,
} from 'lucide-react';
import { api } from '../../shared/api/client.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { PendingContext } from '../../entities/task/contexts.mjs';
import { isOpenTask, isTaskCancelled, isTaskDone } from '../../entities/task/status.mjs';
import { taskDates, taskPriority } from '../../entities/task/presentation.mjs';

function CompletionButton({ record, onComplete, disabled }) {
  const done = isTaskDone(record);
  return (
    <button
      type="button"
      className={
        'mobile-task-check priority-' +
        taskPriority(record.data?.priority) +
        (done ? ' is-done' : '')
      }
      aria-label={(done ? 'Reopen ' : 'Complete ') + record.title}
      disabled={disabled || !onComplete || isTaskCancelled(record) || Boolean(record.archived_at)}
      onClick={() => onComplete(record)}
    >
      <span>{done && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}</span>
    </button>
  );
}

export function MobileTaskView({
  record,
  knownRows,
  projects,
  sections,
  catalog,
  retries,
  onRecord,
  onEdit,
  onClose,
  onBack,
  onOpenChild,
  onComplete,
  onArchive,
  onNavigate,
}) {
  const panel = useRef(null);
  const gesture = useRef(null);
  const [more, setMore] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [showDone, setShowDone] = useState(true);
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const pending = useContext(PendingContext);
  const id = record.id;
  // Refresh after the app-level completion journal starts or settles. A read
  // never guesses the result of a write or overwrites an open draft.
  const pendingKey = [...pending].sort().join('|');
  useEffect(() => {
    let current = true;
    setSnapshot(null);
    Promise.allSettled([api('get', { id }), readAll({ kind: 'Task' })]).then(([task, rows]) => {
      if (!current) return;
      if (task.status === 'fulfilled' && task.value.record?.kind === 'Task')
        onRecord((previous) =>
          previous.id === id && previous.revision > task.value.record.revision
            ? previous
            : task.value.record,
        );
      setSnapshot({
        items: rows.status === 'fulfilled' ? rows.value.items : [],
        partial: rows.status === 'fulfilled' ? rows.value.partial : true,
        error: rows.status === 'rejected' || task.status === 'rejected',
        unavailable: task.status === 'rejected' && task.reason?.code === 'NOT_FOUND',
      });
    });
    return () => {
      current = false;
    };
  }, [id, pendingKey, attempt, onRecord]);
  useMobileSheet(panel, {
    desktop: true,
    initialFocus: '.mobile-task-view-close',
    onEscape: () => (more ? setMore(false) : onBack ? onBack() : onClose()),
  });

  const data = record.data || {};
  const rows = new Map();
  for (const row of snapshot && !snapshot.partial && !snapshot.error
    ? snapshot.items
    : [...knownRows, ...(snapshot?.items || [])]) {
    const prior = rows.get(row.id);
    if (!prior || row.revision >= prior.revision) rows.set(row.id, row);
  }
  const children = [...rows.values()]
    .filter((row) => row.id !== id && row.data?.parent_id === id && !row.archived_at)
    .sort(
      (a, b) =>
        (a.data?.position ?? Infinity) - (b.data?.position ?? Infinity) ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    );
  const childDone = children.filter(isTaskDone).length;
  const project = projects.find((item) => item.id === record.project_id);
  const section = sections.find((item) => item.id === data.section_id);
  const area = (catalog.Area || []).find((item) => item.id === record.area_id);
  const dates = taskDates(data);
  const parent = rows.get(data.parent_id);
  const disabled = pending.has(id) || Boolean(record.archived_at) || Boolean(snapshot?.unavailable);
  const propertyRows = [
    {
      field: 'schedule',
      label: 'Scheduled',
      icon: CalendarDays,
      value: dates.find((item) => item.key === 'scheduled')?.label,
      tone: dates.find((item) => item.key === 'scheduled')?.tone,
    },
    {
      field: 'date',
      label: 'Deadline',
      icon: Clock,
      value: dates.find((item) => item.key === 'deadline')?.label,
      tone: dates.find((item) => item.key === 'deadline')?.tone,
    },
    {
      field: 'priority',
      label: 'Priority',
      icon: Flag,
      value: data.priority && data.priority !== 'normal' ? data.priority : null,
      tone: data.priority ? 'priority-' + data.priority : '',
    },
    { field: 'labels', label: 'Labels', icon: Tags, value: data.labels },
    {
      field: 'project',
      label: 'Move to',
      icon: FolderKanban,
      value: [
        project?.title || (record.project_id ? 'Project' : null),
        area?.title || (record.area_id ? 'Area' : null),
        data.subject_id ? 'Subject' : null,
      ]
        .filter(Boolean)
        .join(' · '),
    },
    {
      field: 'section',
      label: 'Section',
      icon: ListTree,
      value: section?.title || (data.section_id ? 'Linked section' : data.section),
    },
    {
      field: 'status',
      label: 'Status',
      icon: CircleDot,
      value: data.status && data.status !== 'todo' ? data.status : null,
    },
    { field: 'repeat', label: 'Repeat', icon: Repeat2, value: data.repeat },
    {
      field: 'parent',
      label: 'Parent task',
      icon: GitBranch,
      value: parent?.title || (data.parent_id ? 'Linked task' : null),
    },
  ];
  const retryRows = [record, ...children].filter((row) => retries?.has(row.id));
  const propertyButton = ({ field, label, icon: Icon, value, tone }) => (
    <button
      type="button"
      className={
        'mobile-task-property' + (value ? ' has-value' : '') + (tone ? ' tone-' + tone : '')
      }
      aria-label={label}
      key={field}
      disabled={disabled}
      onClick={() => onEdit(field)}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{value || label}</span>
      {value && <small>{label}</small>}
      {value && <ChevronRight size={16} aria-hidden="true" />}
    </button>
  );

  return (
    <div
      className="task-editor-backdrop mobile-task-view-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={panel}
        className="mobile-task-view"
        role="dialog"
        aria-modal="true"
        aria-label="Edit task"
        tabIndex={-1}
      >
        <div
          className="mobile-task-grabber-area"
          aria-hidden="true"
          onPointerDown={(event) => {
            gesture.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerCancel={() => {
            gesture.current = null;
          }}
          onPointerUp={(event) => {
            const start = gesture.current;
            gesture.current = null;
            if (start && event.clientY - start.y > 55 && Math.abs(event.clientX - start.x) < 70)
              onClose();
          }}
        >
          <div className="mobile-task-grabber" />
        </div>
        <header className="mobile-task-view-header">
          {onBack && (
            <button
              type="button"
              className="mobile-task-icon"
              aria-label="Back to parent task"
              onClick={onBack}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <button
            type="button"
            className="mobile-task-breadcrumb"
            disabled={!project || !onNavigate}
            onClick={() => onNavigate('project:' + project.id)}
          >
            <FolderKanban size={16} aria-hidden="true" />
            <span>
              {project?.title || (record.project_id ? 'Project' : 'Inbox')}
              {section ? ' / ' + section.title : ''}
            </span>
          </button>
          <button
            type="button"
            className="mobile-task-icon"
            aria-label="Task actions"
            aria-expanded={more}
            onClick={() => setMore((value) => !value)}
          >
            <Ellipsis size={22} />
          </button>
          <button
            type="button"
            className="mobile-task-icon mobile-task-view-close"
            aria-label="Close task"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </header>
        {more && (
          <div className="mobile-task-more" role="group" aria-label="Task actions">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setMore(false);
                onEdit('title');
              }}
            >
              Edit task name
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setMore(false);
                onEdit('project');
              }}
            >
              Move to…
            </button>
            <button
              type="button"
              disabled={disabled || !onArchive}
              className="mobile-task-danger"
              onClick={onArchive}
            >
              Archive task
            </button>
          </div>
        )}
        <div className="mobile-task-view-scroll">
          {record.archived_at && <p className="planning-caption">This task is archived.</p>}
          {snapshot?.error && (
            <div className="mobile-task-warning" role="status">
              Could not load the complete task snapshot.
              <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                Retry
              </button>
            </div>
          )}
          {retryRows.map((row) => (
            <div className="mobile-task-warning" key={row.id} role="status">
              Task change not confirmed.
              <button type="button" onClick={retries.get(row.id).run}>
                Retry {row.title}
              </button>
            </div>
          ))}
          <div className="mobile-task-view-title">
            <CompletionButton record={record} disabled={disabled} onComplete={onComplete} />
            <button
              type="button"
              className={'mobile-task-name' + (isTaskDone(record) ? ' is-done' : '')}
              aria-label="Edit task name"
              disabled={disabled}
              onClick={() => onEdit('title')}
            >
              {record.title}
            </button>
          </div>
          <button
            type="button"
            className={'mobile-task-description' + (data.description ? ' has-value' : '')}
            aria-label="Edit description"
            disabled={disabled}
            onClick={() => onEdit('description')}
          >
            <AlignLeft size={18} aria-hidden="true" />
            <span>{data.description || 'Description'}</span>
          </button>
          <div className="mobile-task-properties">
            {propertyRows.filter((item) => item.value).map(propertyButton)}
          </div>
          <div className="mobile-task-empty-properties">
            {propertyRows.filter((item) => !item.value).map(propertyButton)}
          </div>
          <div className="mobile-subtasks">
            <button
              type="button"
              className="mobile-subtasks-heading"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              <ChevronDown size={17} className={expanded ? '' : 'is-folded'} aria-hidden="true" />
              <strong>Subtasks</strong>
              <small>
                {childDone}/{children.length}
                {snapshot?.partial ? '+' : ''}
              </small>
            </button>
            {expanded && (
              <>
                {childDone > 0 && (
                  <button
                    type="button"
                    className="mobile-task-text-button"
                    onClick={() => setShowDone((value) => !value)}
                  >
                    {showDone ? 'Hide completed' : 'Show completed'}
                  </button>
                )}
                {children
                  .filter((row) => showDone || !isTaskDone(row))
                  .map((row) => (
                    <div key={row.id} className="mobile-subtask-row">
                      <CompletionButton
                        record={row}
                        onComplete={onComplete}
                        disabled={pending.has(row.id) || disabled}
                      />
                      <button
                        type="button"
                        className={isTaskDone(row) ? 'is-done' : ''}
                        disabled={pending.has(row.id)}
                        onClick={() => onOpenChild(row)}
                      >
                        {row.title}
                      </button>
                      <ChevronRight size={16} aria-hidden="true" />
                    </div>
                  ))}
                {!snapshot && (
                  <p className="planning-caption" role="status">
                    Loading subtasks…
                  </p>
                )}
                {snapshot?.partial && (
                  <p className="planning-caption">
                    Task list is partial (up to 250 loaded). More subtasks may exist.
                  </p>
                )}
                <button
                  type="button"
                  className="mobile-task-add-child"
                  disabled={disabled || !isOpenTask(record)}
                  onClick={() => onEdit('subtask')}
                >
                  <Plus size={19} aria-hidden="true" /> Add subtask
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
