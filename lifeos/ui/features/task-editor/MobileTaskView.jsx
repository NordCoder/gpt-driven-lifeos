import { taskLists } from '../../../domain/task-lists.mjs';
import { Attachments } from '../attachments/Attachments.jsx';
import React, {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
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
import { notesRouteFor } from '../notes/notes-routes.mjs';
import { NativeActionMenu, usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
import {
  emptyTaskActionSource,
  resolveTaskContextAction,
  taskContextActions,
} from '../../entities/task/context-actions.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';
import { ActiveTaskWritesContext, PendingContext } from '../../entities/task/contexts.mjs';
import { isOpenTask, isTaskCancelled, isTaskDone } from '../../entities/task/status.mjs';
import { taskPriority } from '../../entities/task/presentation.mjs';
import { useTaskRecordDates } from '../../entities/task/useTaskRecordDates.mjs';
import { taskRepeatLabel } from '../../entities/task/recurrence-label.mjs';
import { placePopover } from './ui/popover-placement.mjs';

function DesktopPropertyPopover({ children }) {
  const panel = useRef(null);
  useLayoutEffect(() => {
    const node = panel.current;
    const anchor = node.parentElement.querySelector('.mobile-task-property');
    let floating = false;
    if (typeof node.showPopover === 'function') {
      node.setAttribute('popover', 'manual');
      try {
        node.showPopover();
        floating = true;
      } catch {
        node.removeAttribute('popover');
      }
    }
    const position = () => {
      const viewport = window.visualViewport;
      const bounds = {
        left: viewport?.offsetLeft || 0,
        top: viewport?.offsetTop || 0,
        width: viewport?.width || innerWidth,
        height: viewport?.height || innerHeight,
      };
      node.style.maxWidth = Math.max(1, bounds.width - 16) + 'px';
      const box = placePopover(
        anchor.getBoundingClientRect(),
        { width: node.offsetWidth, height: node.scrollHeight + 2 },
        bounds,
      );
      Object.assign(node.style, {
        left: box.left + 'px',
        top: box.top + 'px',
        maxHeight: box.maxHeight + 'px',
      });
    };
    position();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(node);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    const frame = requestAnimationFrame(() => {
      if (!node.contains(document.activeElement)) {
        [...node.querySelectorAll('input, textarea, button:not(:disabled)')]
          .find((item) => item.getClientRects().length)
          ?.focus({ preventScroll: true });
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position);
      if (floating && node.matches(':popover-open')) node.hidePopover();
      node.removeAttribute('popover');
      if (anchor.isConnected)
        requestAnimationFrame(() => {
          if (!anchor.disabled) anchor.focus({ preventScroll: true });
        });
    };
  }, []);
  return (
    <div ref={panel} className="desktop-property-popover">
      {children}
    </div>
  );
}

function CompletionButton({ record, onComplete, disabled, busy = false }) {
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
      aria-busy={busy || undefined}
      onClick={() => onComplete(record)}
    >
      {busy ? (
        <Spinner />
      ) : (
        <span className="mobile-task-circle">
          {done && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
        </span>
      )}
    </button>
  );
}

export function MobileTaskView({
  attachments,
  record,
  knownRows,
  contextActionSource,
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
  desktop = false,
  editingField = null,
  editorContent = null,
  onCancelEdit,
  onPrevious,
  onNext,
}) {
  const panel = useRef(null);
  const [more, setMore] = useState(false);
  const [contextError, setContextError] = useState(false);
  const source = contextActionSource || emptyTaskActionSource;
  const actionSnapshot = useSyncExternalStore(source.subscribe, source.getSnapshot, () => null);
  const [expanded, setExpanded] = useState(true);
  const [showDone, setShowDone] = useState(true);
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const pending = useContext(PendingContext);
  const activeWrites = useContext(ActiveTaskWritesContext);
  const id = record.id;
  // Refresh after the app-level completion journal starts or settles. A read
  // never guesses the result of a write or overwrites an open draft.
  const pendingKey = [...pending].sort().join('|');
  useEffect(() => {
    if (editingField) return;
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
  }, [id, pendingKey, attempt, onRecord, editingField]);
  useMobileSheet(panel, {
    desktop: true,
    initialFocus: '.mobile-task-view-close',
    onEscape: () =>
      editingField ? onCancelEdit?.() : more ? setMore(false) : onBack ? onBack() : onClose(),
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
  const area =
    (catalog.Area || []).find((item) => item.id === record.area_id) ||
    taskLists.find((list) => list.id === record.area_id);
  const destination =
    project?.title ||
    (record.project_id
      ? 'Project'
      : area?.title || (record.area_id ? 'Area' : data.subject_id ? 'Subject' : 'Inbox'));
  const destinationRoute = record.project_id
    ? 'project:' + record.project_id
    : data.subject_id
      ? 'subject:' + data.subject_id
      : record.area_id
        ? 'area:' + record.area_id
        : 'inbox';
  const dates = useTaskRecordDates(record);
  const parent = rows.get(data.parent_id);
  const disabled =
    pending.has(id) ||
    Boolean(record.archived_at) ||
    Boolean(snapshot?.unavailable) ||
    Boolean(editingField);
  const useContextMenu = !desktop || usesNativeActionMenu();
  const bindActions = (items, path = []) =>
    items.map((item) => {
      const next = [...path, item.label];
      return {
        ...item,
        disabled: disabled || item.disabled,
        ...(item.children
          ? { children: bindActions(item.children, next) }
          : {
              onSelect: () => {
                const current = resolveTaskContextAction(source.getSnapshot(), record, next);
                if (disabled || !current) {
                  setContextError(true);
                  setMore(false);
                  return;
                }
                onClose();
                current.onSelect();
              },
            }),
      };
    });
  const contextualActions = useContextMenu
    ? bindActions(taskContextActions(actionSnapshot, record))
    : [];
  const flatContextActions = contextualActions.flatMap((item) => item.children || [item]);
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
    { field: 'repeat', label: 'Repeat', icon: Repeat2, value: taskRepeatLabel(data) },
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
      className={
        'task-editor-backdrop mobile-task-view-backdrop' +
        (desktop ? ' desktop-task-view-backdrop' : '')
      }
      onClick={(event) => {
        if (event.target === event.currentTarget && !editingField) onClose();
      }}
    >
      <section
        ref={panel}
        className={'mobile-task-view' + (desktop ? ' desktop-task-view' : '')}
        role="dialog"
        aria-modal="true"
        aria-label="Edit task"
        tabIndex={-1}
      >
        {!desktop && (
          <SheetGrabber panel={panel} disabled={Boolean(editingField)} onDismiss={onClose} />
        )}
        <header className="mobile-task-view-header">
          {onBack && (
            <button
              type="button"
              className="mobile-task-icon"
              aria-label="Back to parent task"
              disabled={Boolean(editingField)}
              onClick={onBack}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <button
            type="button"
            className="mobile-task-breadcrumb"
            disabled={!onNavigate || Boolean(editingField)}
            onClick={() => onNavigate(destinationRoute)}
          >
            <FolderKanban size={16} aria-hidden="true" />
            <span>
              {destination}
              {section ? ' / ' + section.title : ''}
            </span>
          </button>
          {!snapshot && !editingField && <Spinner label="Loading task details" />}
          {desktop && (
            <div className="desktop-task-navigation">
              <button
                type="button"
                className="mobile-task-icon"
                aria-label="Previous task"
                disabled={!onPrevious || Boolean(editingField)}
                onClick={onPrevious}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                className="mobile-task-icon"
                aria-label="Next task"
                disabled={!onNext || Boolean(editingField)}
                onClick={onNext}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          {usesNativeActionMenu() ? (
            <NativeActionMenu
              label="Task actions"
              className="mobile-task-icon"
              disabled={Boolean(editingField)}
              triggerIcon={<Ellipsis size={22} aria-hidden="true" />}
              actions={[
                { label: 'Edit task name', disabled, onSelect: () => onEdit('title') },
                { label: 'Move to…', disabled, onSelect: () => onEdit('project') },
                ...contextualActions,
                {
                  label: 'Notes',
                  disabled: disabled || !onNavigate,
                  onSelect: () => onNavigate?.(notesRouteFor(record)),
                },
                {
                  label: 'Archive task',
                  disabled: disabled || !onArchive,
                  onSelect: () => onArchive?.(),
                },
              ]}
            />
          ) : (
            <button
              type="button"
              className="mobile-task-icon"
              disabled={Boolean(editingField)}
              aria-label="Task actions"
              aria-expanded={more}
              onClick={() => setMore((value) => !value)}
            >
              <Ellipsis size={22} />
            </button>
          )}
          <button
            type="button"
            className="mobile-task-icon mobile-task-view-close"
            aria-label="Close task"
            disabled={Boolean(editingField)}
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
            {flatContextActions.map((action) => (
              <button
                type="button"
                key={action.label}
                disabled={action.disabled}
                aria-pressed={typeof action.selected === 'boolean' ? action.selected : undefined}
                onClick={action.onSelect}
              >
                {action.label}
              </button>
            ))}
            <button
              type="button"
              disabled={disabled || !onNavigate}
              onClick={() => onNavigate?.(notesRouteFor(record))}
            >
              Notes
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
        <div className="desktop-task-view-body">
          <div className="mobile-task-view-scroll">
            {record.archived_at && <p className="planning-caption">This task is archived.</p>}
            {contextError && (
              <p className="mobile-task-warning" role="status">
                This action is no longer available. Reopen the task from its list.
              </p>
            )}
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
              <CompletionButton
                record={record}
                disabled={disabled}
                busy={activeWrites.has(id)}
                onComplete={onComplete}
              />
              {desktop && editingField === 'title' ? (
                editorContent
              ) : (
                <button
                  type="button"
                  className={'mobile-task-name' + (isTaskDone(record) ? ' is-done' : '')}
                  aria-label="Edit task name"
                  disabled={disabled}
                  onClick={() => onEdit('title')}
                >
                  {record.title}
                </button>
              )}
            </div>
            {desktop && editingField === 'description' ? (
              editorContent
            ) : (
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
            )}
            {!desktop && (
              <>
                <div
                  className="mobile-task-empty-properties"
                  role="group"
                  aria-label="Add task properties"
                >
                  {propertyRows.filter((item) => !item.value).map(propertyButton)}
                </div>
                <div className="mobile-task-properties">
                  {propertyRows.filter((item) => item.value).map(propertyButton)}
                </div>
              </>
            )}
            {attachments && !record.archived_at && (
              <Attachments key={record.id} record={record} writesDisabled={disabled} />
            )}
            <div className="mobile-subtasks">
              <button
                type="button"
                className="mobile-subtasks-heading"
                aria-expanded={expanded}
                disabled={Boolean(editingField)}
                onClick={() => setExpanded((value) => !value)}
              >
                <ChevronDown size={17} className={expanded ? '' : 'is-folded'} aria-hidden="true" />
                <strong>Subtasks</strong>
                {!snapshot && expanded && <Spinner label="Loading subtasks" />}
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
                      disabled={Boolean(editingField)}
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
                          busy={activeWrites.has(row.id)}
                        />
                        <button
                          type="button"
                          className={isTaskDone(row) ? 'is-done' : ''}
                          disabled={pending.has(row.id) || Boolean(editingField)}
                          onClick={() => onOpenChild(row)}
                        >
                          {row.title}
                        </button>
                        <ChevronRight size={16} aria-hidden="true" />
                      </div>
                    ))}
                  {snapshot?.partial && (
                    <p className="planning-caption">
                      Task list is partial (up to 250 loaded). More subtasks may exist.
                    </p>
                  )}
                  {desktop && editingField === 'subtask' ? (
                    editorContent
                  ) : (
                    <button
                      type="button"
                      className="mobile-task-add-child"
                      disabled={disabled || !isOpenTask(record)}
                      onClick={() => onEdit('subtask')}
                    >
                      <Plus size={19} aria-hidden="true" /> Add subtask
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {desktop && (
            <aside className="desktop-task-properties" aria-label="Task properties">
              {propertyRows.map((item) => (
                <div className="desktop-task-property-slot" key={item.field}>
                  {item.value && <div className="desktop-task-property-label">{item.label}</div>}
                  {propertyButton(item)}
                  {editingField === item.field && (
                    <DesktopPropertyPopover>{editorContent}</DesktopPropertyPopover>
                  )}
                </div>
              ))}
            </aside>
          )}
        </div>
      </section>
    </div>
  );
}
