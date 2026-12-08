import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import {
  AlignLeft,
  CalendarDays,
  CircleDot,
  Clock,
  Flag,
  FolderKanban,
  GitBranch,
  ListTree,
  Repeat2,
  Tags,
  X,
} from 'lucide-react';
import { parseDateIntent, parseRepeatIntent, isSupportedRepeat } from '../../task-intent.mjs';
import { draftCache, getDraftKey } from './model/draft-store.mjs';
import { statusOptions, priorities } from './model/options.mjs';
import { labelColor } from '../../entities/task/presentation.mjs';
import { localDate, parseLocalDate, dateKey } from './model/date-utils.mjs';
import {
  clockLabel,
  scheduleAtDay,
  scheduleAtTime,
  shortDateLabel,
} from '../../shared/lib/planning-dates.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { OptionButton } from './ui/OptionButton.jsx';
import { ParentPicker } from './ui/ParentPicker.jsx';
import { changedParentFields } from './model/parent-options.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import {
  sectionMatchesTaskScope,
  sectionAfterScopeChange,
  taskSubjectCollections,
} from './model/task-scope.mjs';

export { clearTaskDraft } from './model/draft-store.mjs';

export default function TaskEditor({
  record,
  defaults = {},
  taskRecords = [],
  projects = [],
  sections = [],
  catalog = {},
  projectId = null,
  sectionId = null,
  onClose,
  onSubmit,
  onRetry,
  onArchive,
  busy = false,
  error = '',
  retryLabel = 'Retry request',
  inline = false,
  submitDisabled = false,
}) {
  const initial = record?.data || defaults.data || {};
  const draftKey = getDraftKey(record, defaults);
  const cached = draftCache.get(draftKey);
  const instanceId = useId();
  const prefix = inline ? 'quick-add-' + instanceId : 'quick-add';
  const titleId = inline ? prefix + '-title' : 'task-editor-title';
  const [title, setTitle] = useState(cached?.title ?? record?.title ?? defaults.initialTitle ?? '');
  const [description, setDescription] = useState(cached?.description ?? initial.description ?? '');
  const [manualDueDate, setManualDueDate] = useState(cached?.manualDueDate ?? null);
  const [scheduledAt, setScheduledAt] = useState(cached?.scheduledAt ?? initial.scheduled_at ?? '');
  const [hasTime, setHasTime] = useState(cached?.hasTime ?? initial.scheduled_has_time === true);
  const [timeError, setTimeError] = useState('');
  const [dateIntent, setDateIntent] = useState(cached?.dateIntent ?? (!inline && !record));
  const [priority, setPriority] = useState(cached?.priority ?? initial.priority ?? 'normal');
  const [labels, setLabels] = useState(cached?.labels ?? String(initial.labels || ''));
  const [status, setStatus] = useState(cached?.status ?? initial.status ?? 'todo');
  const [manualRepeat, setManualRepeat] = useState(cached?.manualRepeat ?? null);
  const [selectedProject, setSelectedProject] = useState(
    cached?.selectedProject ?? record?.project_id ?? defaults.project_id ?? projectId ?? '',
  );
  const [selectedArea, setSelectedArea] = useState(
    cached?.selectedArea ?? record?.area_id ?? defaults.area_id ?? '',
  );
  const [selectedSubject, setSelectedSubject] = useState(
    cached?.selectedSubject ?? initial.subject_id ?? '',
  );
  const [subjectTable, setSubjectTable] = useState('');
  const [subjectRows, setSubjectRows] = useState(null);
  const [subjectAttempt, setSubjectAttempt] = useState(0);
  const [selectedParent, setSelectedParent] = useState(
    cached?.selectedParent ?? initial.parent_id ?? '',
  );
  const [selectedSection, setSelectedSection] = useState(
    cached?.selectedSection ?? initial.section_id ?? defaults.section_id ?? sectionId ?? '',
  );
  const [moveDescendants, setMoveDescendants] = useState(cached?.moveDescendants ?? false);
  const scopeChanged = Boolean(
    record &&
      ((selectedProject || null) !== (record.project_id || null) ||
        (selectedArea || null) !== (record.area_id || null) ||
        (selectedSubject || null) !== (initial.subject_id || null) ||
        (selectedSection || null) !== (initial.section_id || null)),
  );
  const canMoveTree = Boolean(record && !initial.parent_id && !selectedParent && scopeChanged);
  const [activeOption, setActiveOption] = useState(null);
  const [statusDraft, setStatusDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const editorRef = useRef(null);
  const scope = {
    project_id: selectedProject,
    area_id: selectedArea,
    subject_id: selectedSubject,
  };
  const eligibleSections = sections.filter((section) => sectionMatchesTaskScope(section, scope));
  const subjectTables = taskSubjectCollections(catalog);
  useEffect(() => {
    if (!subjectTable) return;
    let active = true;
    setSubjectRows(null);
    readAll({ kind: 'CollectionRecord', collection_id: subjectTable }).then(
      (result) => {
        if (active) setSubjectRows({ table: subjectTable, ...result });
      },
      () => {
        if (active) setSubjectRows({ table: subjectTable, error: true, items: [] });
      },
    );
    return () => {
      active = false;
    };
  }, [subjectTable, subjectAttempt]);
  const currentSubjectRows = subjectRows?.table === subjectTable ? subjectRows : null;

  function changeScope(field, value) {
    if (scope[field] === value) return;
    const next = { ...scope, [field]: value };
    setSelectedProject(next.project_id);
    setSelectedArea(next.area_id);
    setSelectedSubject(next.subject_id);
    setSelectedSection((current) => sectionAfterScopeChange(current, sections, next));
  }

  const repeatIntent = useMemo(
    () => (inline || record ? '' : parseRepeatIntent(title)),
    [title, inline, record],
  );
  const recognized = useMemo(
    () => parseDateIntent(repeatIntent ? title.replace(repeatIntent, ' ') : title),
    [title, repeatIntent],
  );
  const dueDate =
    manualDueDate !== null
      ? manualDueDate
      : dateIntent && recognized
        ? recognized.date
        : initial.due_date || '';
  const repeat = manualRepeat !== null ? manualRepeat : repeatIntent || initial.repeat || '';
  const repeatError =
    repeat.trim() !== String(initial.repeat || '').trim() && !isSupportedRepeat(repeat)
      ? 'Unsupported recurrence. Use daily, weekly, or a supported Russian weekday phrase.'
      : '';
  const highlightedTitle = useMemo(() => {
    if (!dateIntent || !recognized) return title;
    const index = title.toLocaleLowerCase().indexOf(recognized.phrase.toLocaleLowerCase());
    if (index < 0) return title;
    return (
      <>
        {title.slice(0, index)}
        <mark>{title.slice(index, index + recognized.phrase.length)}</mark>
        {title.slice(index + recognized.phrase.length)}
      </>
    );
  }, [title, dateIntent, recognized]);
  const knownLabels = useMemo(
    () => [
      ...new Set(
        taskRecords.flatMap((task) =>
          String(task.data?.labels || '')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ),
    ],
    [taskRecords],
  );
  const knownStatuses = useMemo(
    () => [
      ...new Set([
        ...statusOptions,
        ...taskRecords.map((task) => task.data?.status).filter(Boolean),
      ]),
    ],
    [taskRecords],
  );
  const atTail = inline || record ? null : /(?:^|\s)@([\p{L}\d_-]*)$/u.exec(title);
  const query = atTail?.[1] || '';
  const matchingStatuses = knownStatuses.filter(
    (value) => !query || value.toLocaleLowerCase().startsWith(query.toLocaleLowerCase()),
  );
  const matchingLabels = knownLabels.filter(
    (value) => !query || value.toLocaleLowerCase().startsWith(query.toLocaleLowerCase()),
  );

  function snapshot() {
    return {
      title,
      description,
      manualDueDate,
      scheduledAt,
      hasTime,
      dateIntent,
      priority,
      labels,
      status,
      manualRepeat,
      selectedProject,
      selectedArea,
      selectedSubject,
      selectedParent,
      selectedSection,
      moveDescendants,
    };
  }

  function close() {
    if (busy || onRetry) return;
    if (inline) draftCache.delete(draftKey);
    else draftCache.set(draftKey, snapshot());
    onClose?.();
  }

  useEffect(() => {
    if (inline && !busy && !onRetry) draftCache.set(draftKey, snapshot());
  });

  // The listeners must persist the latest draft, but they only branch on these
  // three values. Keeping `close` in a ref lets the effect register once instead
  // of re-subscribing on every keystroke.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (inline && !editorRef.current?.contains(document.activeElement)) return;
      if (event.key === 'Escape' && activeOption) {
        setActiveOption(null);
      } else if (event.key === 'Escape' && !busy && !onRetry) {
        event.preventDefault();
        closeRef.current();
      }
    };
    const handlePointerDown = (event) => {
      if (!editorRef.current?.contains(event.target) && !busy && !onRetry) {
        if (inline) setActiveOption(null);
        else closeRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [busy, onRetry, activeOption, inline]);

  function chooseSchedule(day) {
    if (!day) {
      setScheduledAt('');
      setHasTime(false);
      setTimeError('');
      return;
    }
    const next =
      hasTime && scheduledAt
        ? scheduleAtTime(day, clockLabel(scheduledAt))
        : scheduleAtDay(day, scheduledAt);
    if (!next) {
      setTimeError('This local time is unavailable. Choose another time.');
      return;
    }
    setScheduledAt(next);
    setTimeError('');
  }

  function chooseDate(value) {
    setManualDueDate(value);
    setActiveOption(null);
  }

  function addLabel(value) {
    const next = [
      ...new Set(
        [
          ...labels
            .split(',')
            .map((label) => label.trim())
            .filter(Boolean),
          value.trim(),
        ].filter(Boolean),
      ),
    ];
    setLabels(next.join(', '));
    setLabelDraft('');
  }

  function chooseStatus(value) {
    setStatus(value);
    if (atTail) setTitle((current) => current.replace(/(?:^|\s)@[\p{L}\d_-]*$/u, '').trimEnd());
    setStatusDraft('');
    setActiveOption(null);
  }

  function chooseLabel(value) {
    addLabel(value);
    if (atTail) setTitle((current) => current.replace(/(?:^|\s)@[\p{L}\d_-]*$/u, '').trimEnd());
    setStatusDraft('');
    setActiveOption(null);
  }

  function submit(event) {
    event.preventDefault();
    if (busy || submitDisabled || timeError || repeatError) return;
    if (error && onRetry) {
      onRetry();
      return;
    }
    if (!title.trim()) return;

    let cleanTitle = title.trim();
    const titleLabels =
      inline || record
        ? []
        : [...cleanTitle.matchAll(/#([\p{L}\d_-]+)/gu)].map((match) => match[1]);
    if (titleLabels.length)
      cleanTitle = cleanTitle
        .replace(/#[\p{L}\d_-]+/gu, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    if (repeatIntent)
      cleanTitle = cleanTitle
        .replace(repeatIntent, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    if (recognized && dateIntent)
      cleanTitle = cleanTitle
        .replace(recognized.phrase, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();

    const allLabels = [
      ...new Set([
        ...labels
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        ...titleLabels,
      ]),
    ].join(', ');
    const data = {
      ...initial,
      ...changedParentFields(initial, selectedParent),
      description: description.trim() || null,
      due_date: dueDate || null,
      ...(scheduledAt || initial.scheduled_at || initial.scheduled_has_time
        ? { scheduled_at: scheduledAt || null, scheduled_has_time: Boolean(scheduledAt && hasTime) }
        : {}),
      priority,
      labels: allLabels || null,
      status: status.trim() || 'todo',
      repeat: repeat.trim() || null,
      section_id: selectedSection || null,
      ...(selectedSubject || initial.subject_id ? { subject_id: selectedSubject || null } : {}),
      ...(selectedSection ||
      selectedSection !== (initial.section_id || defaults.section_id || sectionId || '') ||
      selectedProject !== (record?.project_id || defaults.project_id || projectId || '') ||
      selectedArea !== (record?.area_id || defaults.area_id || '') ||
      selectedSubject !== (initial.subject_id || '')
        ? { section: null }
        : {}),
    };
    draftCache.set(draftKey, snapshot());
    setActiveOption(null);
    onSubmit?.({
      title: cleanTitle,
      data,
      project_id: selectedProject || null,
      area_id: selectedArea || null,
      section_id: selectedSection || null,
      moveTree: canMoveTree && moveDescendants,
    });
  }

  const mobile = useMobileSheet(editorRef, {
    initialFocus: '#task-editor-title',
    enabled: !inline,
  });
  // Desktop quick add is intentionally nonmodal. Its autofocus can run before
  // the preceding Add menu releases focus, so finish the initial handoff here.
  useEffect(() => {
    const node = editorRef.current;
    if (!inline && node && !node.contains(document.activeElement))
      node.querySelector('#task-editor-title')?.focus({ preventScroll: true });
  }, [inline]);
  const statusValue = status && status !== 'todo' ? status : '';
  const priorityValue = priority !== 'normal' ? priority : '';
  const dateValue = dueDate ? shortDateLabel(dueDate) : '';
  const scheduledDay = scheduledAt ? dateKey(new Date(scheduledAt)) : '';
  const sectionName = sections.find((section) => section.id === selectedSection)?.title;
  const projectName = projects.find((project) => project.id === selectedProject)?.title;

  const form = (
    <form
      ref={editorRef}
      className={'task-editor quick-add' + (inline ? ' inline-task-add unified-composer' : '')}
      onSubmit={submit}
      role={inline ? undefined : 'dialog'}
      aria-modal={inline ? undefined : mobile}
      aria-label={inline ? 'Quick add task' : record ? 'Edit task' : 'Create task'}
    >
      {!inline && (
        <div className={'mobile-task-heading' + (record ? ' inspector-heading' : '')}>
          {record ? 'Edit task' : 'New task'}
        </div>
      )}
      <fieldset className="composer-fields" disabled={busy || Boolean(onRetry)}>
        <div className="quick-add-title-wrap">
          <div className="quick-add-highlight" aria-hidden="true">
            {highlightedTitle}
            <br />
          </div>
          <textarea
            id={titleId}
            autoFocus={inline || !mobile}
            enterKeyHint="done"
            rows="1"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setActiveOption(null);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent?.isComposing) return;
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                atTail &&
                (matchingStatuses.length || matchingLabels.length)
              ) {
                event.preventDefault();
                if (matchingStatuses[0]) chooseStatus(matchingStatuses[0]);
                else chooseLabel(matchingLabels[0]);
                return;
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            maxLength={300}
            placeholder="Task name"
            aria-label="Task name"
          />
          <button
            type="button"
            className="quick-add-close"
            onClick={close}
            disabled={busy || Boolean(onRetry)}
            aria-label="Close quick add"
            title="Close"
          >
            <X size={17} />
          </button>
        </div>
        {atTail && (
          <div className="quick-add-suggestions" role="listbox">
            {matchingStatuses.map((value) => (
              <button
                type="button"
                role="option"
                aria-selected="false"
                key={`status-${value}`}
                onClick={() => chooseStatus(value)}
              >
                <CircleDot size={14} />@{value}
              </button>
            ))}
            {matchingLabels.map((value) => (
              <button
                type="button"
                role="option"
                aria-selected="false"
                key={`label-${value}`}
                onClick={() => chooseLabel(value)}
              >
                <Tags size={14} />#{value}
              </button>
            ))}
            <div className="quick-add-custom-status">
              <label htmlFor={prefix + '-status'}>New status</label>
              <input
                id={prefix + '-status'}
                value={statusDraft}
                onChange={(event) => setStatusDraft(event.target.value)}
                placeholder="Type a status"
              />
              <button
                type="button"
                disabled={!statusDraft.trim()}
                onClick={() => chooseStatus(statusDraft.trim())}
              >
                Use
              </button>
            </div>
          </div>
        )}
        {recognized && (
          <div className="quick-add-intent">
            <CalendarDays size={14} />
            <span>{recognized.date}</span>
            <label>
              <input
                type="checkbox"
                checked={dateIntent}
                onChange={(event) => setDateIntent(event.target.checked)}
              />
              Use date as deadline
            </label>
          </div>
        )}
        {repeatIntent && (
          <div className="quick-add-intent">
            <Repeat2 size={14} />
            <span>{repeatIntent}</span>
          </div>
        )}
        <div className="quick-add-toolbar">
          <OptionButton
            id="date"
            label="Deadline"
            value={dateValue}
            icon={CalendarDays}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <DayPicker
              mode="single"
              selected={parseLocalDate(dueDate)}
              defaultMonth={parseLocalDate(dueDate) || parseLocalDate(localDate())}
              onSelect={(date) => {
                setManualDueDate(date ? dateKey(date) : '');
                setActiveOption(null);
              }}
              showOutsideDays
              fixedWeeks
              aria-label="Choose due date"
            />
            <label className="quick-add-menu-label">
              Due date
              <input
                type="date"
                aria-label="Due date"
                value={dueDate}
                onChange={(event) => setManualDueDate(event.target.value)}
              />
            </label>
            <div className="quick-add-choice-row">
              <button type="button" onClick={() => chooseDate(localDate())}>
                Today
              </button>
              <button type="button" onClick={() => chooseDate(localDate(1))}>
                Tomorrow
              </button>
              <button type="button" onClick={() => chooseDate('')}>
                Clear
              </button>
            </div>
            {recognized && (
              <label className="quick-add-check">
                <input
                  type="checkbox"
                  checked={dateIntent}
                  onChange={(event) => setDateIntent(event.target.checked)}
                />
                Use deadline from title
              </label>
            )}
          </OptionButton>
          <OptionButton
            id="schedule"
            label="Scheduled"
            value={
              scheduledDay
                ? shortDateLabel(scheduledDay) + (hasTime ? ' ' + clockLabel(scheduledAt) : '')
                : ''
            }
            icon={Clock}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <DayPicker
              mode="single"
              selected={parseLocalDate(scheduledDay)}
              defaultMonth={parseLocalDate(scheduledDay) || parseLocalDate(localDate())}
              onSelect={(date) => chooseSchedule(date ? dateKey(date) : '')}
              showOutsideDays
              fixedWeeks
              aria-label="Choose scheduled date"
            />
            <label className="quick-add-menu-label">
              Planned day
              <input
                type="date"
                value={scheduledDay}
                aria-label="Planned day"
                onChange={(event) => chooseSchedule(event.target.value)}
              />
            </label>
            <label className="quick-add-menu-label">
              Time (optional)
              <input
                aria-label="Scheduled time"
                type="time"
                disabled={!scheduledDay}
                value={scheduledDay && hasTime ? clockLabel(scheduledAt) : ''}
                onChange={(event) => {
                  const value = event.target.value;
                  if (!value) {
                    setScheduledAt(scheduleAtDay(scheduledDay));
                    setHasTime(false);
                    setTimeError('');
                    return;
                  }
                  const next = scheduleAtTime(scheduledDay, value);
                  if (!next) {
                    setTimeError('This local time is unavailable. Choose another time.');
                    return;
                  }
                  setScheduledAt(next);
                  setHasTime(true);
                  setTimeError('');
                }}
              />
            </label>
            <div className="quick-add-choice-row">
              <button
                type="button"
                onClick={() => {
                  chooseSchedule(localDate());
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  chooseSchedule(localDate(1));
                }}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => {
                  setScheduledAt('');
                  setHasTime(false);
                  setTimeError('');
                  setActiveOption(null);
                }}
              >
                Clear
              </button>
            </div>
          </OptionButton>
          <OptionButton
            id="priority"
            label="Priority"
            value={priorityValue}
            icon={Flag}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <div className="quick-add-priority-list">
              {priorities.map((item) => (
                <button
                  type="button"
                  className={`priority-${item.value}${priority === item.value ? ' selected' : ''}`}
                  key={item.value}
                  onClick={() => {
                    setPriority(item.value);
                    setActiveOption(null);
                  }}
                >
                  <i />
                  <span>{item.label}</span>
                  {priority === item.value && <b>✓</b>}
                </button>
              ))}
            </div>
          </OptionButton>
          <OptionButton
            id="project"
            label="Project"
            value={projectName}
            icon={FolderKanban}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Project
              <select
                aria-label="Project"
                value={selectedProject}
                onChange={(event) => changeScope('project_id', event.target.value)}
              >
                <option value="">Inbox</option>
                {selectedProject && !projects.some((project) => project.id === selectedProject) && (
                  <option value={selectedProject}>Current project</option>
                )}
                {projects.map((project) => (
                  <option value={project.id} key={project.id}>
                    {project.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="quick-add-menu-label">
              Area
              <select
                aria-label="Area"
                value={selectedArea}
                onChange={(event) => changeScope('area_id', event.target.value)}
              >
                <option value="">No area</option>
                {selectedArea && !(catalog.Area || []).some((area) => area.id === selectedArea) && (
                  <option value={selectedArea}>Current area</option>
                )}
                {(catalog.Area || [])
                  .filter((area) => !area.archived_at)
                  .map((area) => (
                    <option value={area.id} key={area.id}>
                      {area.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="quick-add-menu-label">
              Subject collection
              <select
                aria-label="Subject collection"
                value={subjectTable}
                onChange={(event) => setSubjectTable(event.target.value)}
              >
                <option value="">Choose subject collection</option>
                {subjectTables.map((table) => (
                  <option value={table.id} key={table.id}>
                    {table.title}
                    {catalog.Area?.find((area) => area.id === table.area_id)?.title
                      ? ' · ' + catalog.Area.find((area) => area.id === table.area_id).title
                      : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="quick-add-menu-label">
              Subject
              <select
                aria-label="Subject"
                value={selectedSubject}
                onChange={(event) => changeScope('subject_id', event.target.value)}
              >
                <option value="">No subject</option>
                {selectedSubject &&
                  !currentSubjectRows?.items.some((row) => row.id === selectedSubject) && (
                    <option value={selectedSubject}>Current subject</option>
                  )}
                {(currentSubjectRows?.items || [])
                  .filter((row) => !row.archived_at)
                  .map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.title}
                    </option>
                  ))}
              </select>
            </label>
            {subjectTable && !currentSubjectRows && (
              <p className="planning-caption">Loading subjects…</p>
            )}
            {currentSubjectRows?.partial && (
              <p className="planning-caption">Subject list is partial.</p>
            )}
            {currentSubjectRows?.error && (
              <button type="button" onClick={() => setSubjectAttempt((value) => value + 1)}>
                Retry subjects
              </button>
            )}
            <p className="planning-caption">
              Project, area and subject are independent. Changing one keeps the others and clears
              only an incompatible section.
            </p>
          </OptionButton>
          <OptionButton
            id="section"
            label="Section"
            value={sectionName}
            icon={ListTree}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <div className="task-editor-fields">
              <label className="quick-add-menu-label">
                Section
                <select
                  aria-label="Section"
                  value={selectedSection}
                  onChange={(event) => setSelectedSection(event.target.value)}
                >
                  <option value="">No section</option>
                  {selectedSection &&
                    !eligibleSections.some((section) => section.id === selectedSection) && (
                      <option value={selectedSection}>Current section (unavailable)</option>
                    )}
                  {eligibleSections.map((section) => (
                    <option value={section.id || section.key} key={section.id || section.key}>
                      {section.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </OptionButton>
          {record && (
            <OptionButton
              id="parent"
              label="Parent task"
              value={
                selectedParent
                  ? taskRecords.find((row) => row.id === selectedParent)?.title || 'Linked'
                  : ''
              }
              icon={GitBranch}
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <ParentPicker
                record={record}
                scope={scope}
                knownRows={taskRecords}
                value={selectedParent}
                onChange={setSelectedParent}
              />
            </OptionButton>
          )}
          <OptionButton
            id="status"
            label="Status"
            value={statusValue}
            icon={CircleDot}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Status
              <input
                list={prefix + '-status-options'}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                placeholder="todo"
              />
              <datalist id={prefix + '-status-options'}>
                {knownStatuses.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
          </OptionButton>
          <OptionButton
            id="labels"
            label="Labels"
            value={labels}
            icon={Tags}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Labels
              <input
                value={labels}
                onChange={(event) => setLabels(event.target.value)}
                placeholder="work, personal"
              />
            </label>
            <div className="quick-add-chips">
              {knownLabels.map((label) => (
                <button
                  type="button"
                  key={label}
                  className={'label-' + labelColor(label)}
                  onClick={() => addLabel(label)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="quick-add-inline-add">
              <input
                value={labelDraft}
                onChange={(event) => setLabelDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent?.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (labelDraft.trim()) addLabel(labelDraft);
                  }
                }}
                placeholder="Add label"
              />
              <button
                type="button"
                disabled={!labelDraft.trim()}
                onClick={() => addLabel(labelDraft)}
              >
                Add
              </button>
            </div>
          </OptionButton>
          <OptionButton
            id="repeat"
            label="Repeat"
            value={repeat}
            icon={Repeat2}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Repeat
              <input
                value={repeat}
                onChange={(event) => setManualRepeat(event.target.value)}
                placeholder="Daily, weekly, каждый день"
              />
            </label>
            {repeatIntent && (
              <button
                type="button"
                className="quick-add-intent-choice"
                onClick={() => {
                  setManualRepeat(repeatIntent);
                  setActiveOption(null);
                }}
              >
                Use “{repeatIntent}” from title
              </button>
            )}
          </OptionButton>
          <OptionButton
            id="description"
            label="Description"
            value={description ? 'Added' : ''}
            icon={AlignLeft}
            prefix={prefix}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Description
              <textarea
                rows="4"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Add details"
              />
            </label>
          </OptionButton>
        </div>
        {scopeChanged && (
          <div className="task-editor-fields">
            {canMoveTree && (
              <label className="quick-add-intent">
                <input
                  type="checkbox"
                  checked={moveDescendants}
                  onChange={(event) => setMoveDescendants(event.target.checked)}
                />
                Move task and its subtasks
              </label>
            )}
            <p className="planning-caption">
              {canMoveTree && moveDescendants
                ? 'Changed relations apply to every descendant, including archived tasks. Incompatible sections are cleared.'
                : 'Only this task moves. Its parent and descendants retain their own relations.'}
            </p>
          </div>
        )}
      </fieldset>
      {(timeError || repeatError) && (
        <p className="task-editor-error" role="alert">
          {timeError || repeatError}
        </p>
      )}
      {error && (
        <p className="task-editor-error" role="alert">
          {error}
        </p>
      )}
      <div className="quick-add-footer">
        <span>{projectName || (selectedProject ? 'Project' : 'Inbox')}</span>
        {onArchive && (
          <button
            className="composer-cancel task-archive-action"
            type="button"
            disabled={busy || Boolean(onRetry)}
            onClick={onArchive}
          >
            Archive task
          </button>
        )}
        {inline && (
          <button
            className="composer-cancel"
            type="button"
            disabled={busy || Boolean(onRetry)}
            onClick={close}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={
            busy ||
            submitDisabled ||
            Boolean(timeError || repeatError) ||
            (!title.trim() && !onRetry)
          }
        >
          {busy ? 'Saving…' : error ? retryLabel : record ? 'Save' : 'Add task'}
        </button>
      </div>
    </form>
  );
  return inline ? (
    form
  ) : (
    <div className={'task-editor-backdrop' + (record ? ' task-inspector-backdrop' : '')}>
      {form}
    </div>
  );
}
