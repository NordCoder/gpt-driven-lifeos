import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import {
  AlignLeft,
  CalendarDays,
  CircleDot,
  Clock,
  Flag,
  FolderKanban,
  ListTree,
  Repeat2,
  Tags,
  X,
} from 'lucide-react';
import { parseDateIntent, parseRepeatIntent } from '../../task-intent.mjs';
import { draftCache, getDraftKey } from './model/draft-store.mjs';
import { statusOptions, priorities } from './model/options.mjs';
import { labelColor } from '../../entities/task/presentation.mjs';
import { localDate, parseLocalDate, dateKey } from './model/date-utils.mjs';
import { scheduleAtDay, shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { OptionButton } from './ui/OptionButton.jsx';

export { clearTaskDraft } from './model/draft-store.mjs';

export default function TaskEditor({
  record,
  defaults = {},
  taskRecords = [],
  projects = [],
  sections = [],
  projectId = null,
  sectionId = null,
  onClose,
  onSubmit,
  onRetry,
  busy = false,
  error = '',
  retryLabel = 'Retry request',
}) {
  const initial = record?.data || defaults.data || {};
  const draftKey = getDraftKey(record, defaults);
  const cached = draftCache.get(draftKey);
  const [title, setTitle] = useState(cached?.title ?? record?.title ?? defaults.initialTitle ?? '');
  const [description, setDescription] = useState(cached?.description ?? initial.description ?? '');
  const [manualDueDate, setManualDueDate] = useState(cached?.manualDueDate ?? null);
  const [scheduledAt, setScheduledAt] = useState(cached?.scheduledAt ?? initial.scheduled_at ?? '');
  const [dateIntent, setDateIntent] = useState(cached?.dateIntent ?? true);
  const [priority, setPriority] = useState(cached?.priority ?? initial.priority ?? 'normal');
  const [labels, setLabels] = useState(cached?.labels ?? String(initial.labels || ''));
  const [status, setStatus] = useState(cached?.status ?? initial.status ?? 'todo');
  const [manualRepeat, setManualRepeat] = useState(cached?.manualRepeat ?? null);
  const [selectedProject, setSelectedProject] = useState(
    cached?.selectedProject ?? record?.project_id ?? defaults.project_id ?? projectId ?? '',
  );
  const [selectedSection, setSelectedSection] = useState(
    cached?.selectedSection ?? initial.section_id ?? defaults.section_id ?? sectionId ?? '',
  );
  const [activeOption, setActiveOption] = useState(null);
  const [statusDraft, setStatusDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const editorRef = useRef(null);

  const repeatIntent = useMemo(() => parseRepeatIntent(title), [title]);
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
  const atTail = /(?:^|\s)@([\p{L}\d_-]*)$/u.exec(title);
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
      dateIntent,
      priority,
      labels,
      status,
      manualRepeat,
      selectedProject,
      selectedSection,
    };
  }

  function close() {
    if (busy || onRetry) return;
    draftCache.set(draftKey, snapshot());
    onClose?.();
  }

  // The listeners must persist the latest draft, but they only branch on these
  // three values. Keeping `close` in a ref lets the effect register once instead
  // of re-subscribing on every keystroke.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && activeOption) {
        setActiveOption(null);
      } else if (event.key === 'Escape' && !busy && !onRetry) {
        event.preventDefault();
        closeRef.current();
      }
    };
    const handlePointerDown = (event) => {
      if (!editorRef.current?.contains(event.target) && !busy && !onRetry) closeRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [busy, onRetry, activeOption]);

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
    setTitle((current) => current.replace(/(?:^|\s)@[\p{L}\d_-]*$/u, '').trimEnd());
    setStatusDraft('');
    setActiveOption(null);
  }

  function chooseLabel(value) {
    addLabel(value);
    setTitle((current) => current.replace(/(?:^|\s)@[\p{L}\d_-]*$/u, '').trimEnd());
    setStatusDraft('');
    setActiveOption(null);
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (error && onRetry) {
      onRetry();
      return;
    }
    if (!title.trim()) return;

    let cleanTitle = title.trim();
    const titleLabels = [...cleanTitle.matchAll(/#([\p{L}\d_-]+)/gu)].map((match) => match[1]);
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
      description: description.trim() || null,
      due_date: dueDate || null,
      ...(scheduledAt || initial.scheduled_at ? { scheduled_at: scheduledAt || null } : {}),
      priority,
      labels: allLabels || null,
      status,
      repeat: repeat || null,
      section_id: selectedSection || null,
    };
    draftCache.set(draftKey, snapshot());
    onSubmit?.({
      title: cleanTitle,
      data,
      project_id: selectedProject || null,
      section_id: selectedSection || null,
    });
  }

  const mobile = useMobileSheet(editorRef, { initialFocus: '#task-editor-title' });
  const statusValue = status && status !== 'todo' ? status : '';
  const priorityValue = priority !== 'normal' ? priority : '';
  const dateValue = dueDate ? shortDateLabel(dueDate) : '';
  const scheduledDay = scheduledAt ? dateKey(new Date(scheduledAt)) : '';
  const sectionName = sections.find((section) => section.id === selectedSection)?.title;
  const projectName = projects.find((project) => project.id === selectedProject)?.title;

  return (
    <div className={'task-editor-backdrop' + (record ? ' task-inspector-backdrop' : '')}>
      <form
        ref={editorRef}
        className="task-editor quick-add"
        onSubmit={submit}
        role="dialog"
        aria-modal={mobile}
        aria-label={record ? 'Edit task' : 'Create task'}
      >
        <div className={'mobile-task-heading' + (record ? ' inspector-heading' : '')}>
          {record ? 'Edit task' : 'New task'}
        </div>
        <div className="quick-add-title-wrap">
          <div className="quick-add-highlight" aria-hidden="true">
            {highlightedTitle}
            <br />
          </div>
          <textarea
            id="task-editor-title"
            autoFocus={!mobile}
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
            placeholder="What needs to get done?"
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
              <label htmlFor="quick-add-status">New status</label>
              <input
                id="quick-add-status"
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
            value={scheduledDay ? shortDateLabel(scheduledDay) : ''}
            icon={Clock}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Planned day
              <input
                type="date"
                value={scheduledDay}
                onChange={(event) => setScheduledAt(scheduleAtDay(event.target.value, scheduledAt))}
              />
            </label>
            <div className="quick-add-choice-row">
              <button
                type="button"
                onClick={() => {
                  setScheduledAt(scheduleAtDay(localDate(), scheduledAt));
                  setActiveOption(null);
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setScheduledAt(scheduleAtDay(localDate(1), scheduledAt));
                  setActiveOption(null);
                }}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => {
                  setScheduledAt('');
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
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Project
              <select
                value={selectedProject}
                onChange={(event) => {
                  setSelectedProject(event.target.value);
                  setSelectedSection('');
                }}
              >
                <option value="">No project</option>
                {projects.map((project) => (
                  <option value={project.id} key={project.id}>
                    {project.title}
                  </option>
                ))}
              </select>
            </label>
          </OptionButton>
          <OptionButton
            id="section"
            label="Section"
            value={sectionName}
            icon={ListTree}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <div className="task-editor-fields">
              <label className="quick-add-menu-label">
                Section
                <select
                  value={selectedSection}
                  onChange={(event) => setSelectedSection(event.target.value)}
                >
                  <option value="">No section</option>
                  {sections
                    .filter(
                      (section) =>
                        section.data?.scope_type !== 'project' ||
                        section.data?.scope_id === selectedProject,
                    )
                    .map((section) => (
                      <option value={section.id || section.key} key={section.id || section.key}>
                        {section.title}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </OptionButton>
          <OptionButton
            id="status"
            label="Status"
            value={statusValue}
            icon={CircleDot}
            activeOption={activeOption}
            setActiveOption={setActiveOption}
          >
            <label className="quick-add-menu-label">
              Status
              <input
                list="quick-add-status-options"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                placeholder="todo"
              />
              <datalist id="quick-add-status-options">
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
                  if (event.key === 'Enter' && labelDraft.trim()) {
                    event.preventDefault();
                    addLabel(labelDraft);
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
        {error && (
          <p className="task-editor-error" role="alert">
            {error}
          </p>
        )}
        <div className="quick-add-footer">
          <span>{record ? 'Edit task' : 'Quick add'}</span>
          <button type="submit" disabled={busy || (!title.trim() && !onRetry)}>
            {busy ? 'Saving…' : error ? retryLabel : record ? 'Save' : 'Add task'}
          </button>
        </div>
      </form>
    </div>
  );
}
