import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { taskLists } from '../../../domain/task-lists.mjs';
import { Spinner, BusyContent } from '../../shared/ui/Spinner.jsx';
import {
  AlignLeft,
  ArrowUp,
  CalendarDays,
  CircleDot,
  Flag,
  FolderKanban,
  GitBranch,
  ListTree,
  Minus,
  Paperclip,
  Plus,
  Repeat2,
  Tags,
  Target,
  Timer,
  X,
} from 'lucide-react';
import {
  intentReference,
  remapRejectedSpans,
  resolveTemporalDraft,
  sameIntentSpan,
} from './model/temporal-draft.mjs';
import { IntentHighlight, SmartIntentPreview } from './ui/SmartIntentPreview.jsx';
import { TemporalPicker } from './temporal-picker/TemporalPicker.jsx';
import { draftCache, getDraftKey, closedTaskDrafts, shelveTask } from './model/draft-store.mjs';
import { statusOptions, priorities } from './model/options.mjs';
import { dueLabel, dueTone } from '../../entities/task/dates.mjs';
import { DurationPicker } from './ui/DurationPicker.jsx';
import { labelColor, taskDurationLabel } from '../../entities/task/presentation.mjs';
import { literalRanges } from '../../entities/task/intent/one-off.mjs';
import { projectCommandScope, scopeSuggestions } from './model/scope-intent.mjs';
import { dateKey } from './model/date-utils.mjs';
import { clockLabel, shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { PopoverActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { attachmentFileError } from '../attachments/Attachments.jsx';
import { TaskDraftFiles } from './ui/TaskDraftFiles.jsx';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';
import { OptionButton, MobileTaskOptions } from './ui/OptionButton.jsx';
import { TaskChoiceSelect } from './ui/TaskChoiceSelect.jsx';
import { ParentPicker } from './ui/ParentPicker.jsx';
import { changedParentFields } from './model/parent-options.mjs';
import { readAll } from '../../shared/api/pagination.mjs';
import {
  sectionMatchesTaskScope,
  sectionAfterScopeChange,
  taskSubjectCollections,
} from './model/task-scope.mjs';

export { clearTaskDraft } from './model/draft-store.mjs';

const EMPTY_INITIAL = Object.freeze({});

function syncTitleScroll(field, highlight) {
  if (!field || !highlight) return;
  if (highlight.scrollTop !== field.scrollTop) highlight.scrollTop = field.scrollTop;
  if (highlight.scrollLeft !== field.scrollLeft) highlight.scrollLeft = field.scrollLeft;
}

// On mobile the scrolling tools share the fixed submit row. Keep the option
// components in their provider so their panels still open in the sheet body.
function TaskToolbar({ mobile, host, children }) {
  const toolbar = <div className="quick-add-toolbar">{children}</div>;
  if (!mobile) return toolbar;
  return host && createPortal(toolbar, host);
}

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
  allowAttachments = false,
  upload,
  onFinishUploads,
  busy = false,
  spinning = busy,
  error = '',
  retryLabel = 'Retry request',
  inline = false,
  submitDisabled = false,
  mobileMode = false,
  mobileField = null,
  desktopMode = false,
  embedded = false,
}) {
  const initial = record?.data || defaults.data || EMPTY_INITIAL;
  const draftKey = getDraftKey(record, defaults);
  const cached = mobileField
    ? null
    : record || inline
      ? draftCache.get(draftKey)
      : closedTaskDrafts.get(defaults.draftId)?.snapshot;
  const instanceId = useId();
  const prefix = inline ? 'quick-add-' + instanceId : 'quick-add';
  const titleId = inline ? prefix + '-title' : 'task-editor-title';
  const [titleDraft, setTitleDraft] = useState(() => ({
    title: cached?.title ?? record?.title ?? defaults.initialTitle ?? '',
    rejectedSpans: cached?.rejectedSpans ?? [],
  }));
  const { title, rejectedSpans } = titleDraft;
  const [reference] = useState(() => cached?.intentReference ?? intentReference());
  function setTitle(value) {
    setTitleDraft((previous) => {
      const next = typeof value === 'function' ? value(previous.title) : value;
      return {
        title: next,
        rejectedSpans: remapRejectedSpans(previous.title, next, previous.rejectedSpans),
      };
    });
  }
  const [description, setDescription] = useState(cached?.description ?? initial.description ?? '');
  const fileInput = useRef(null);
  const [files, setFiles] = useState(() => (allowAttachments ? (cached?.files ?? []) : []));
  const [fileError, setFileError] = useState('');
  const [manualDueDate, setManualDueDate] = useState(cached?.manualDueDate ?? null);
  // Undefined follows the parsed estimate. Empty explicitly removes a saved or inferred duration.
  const [manualDuration, setDuration] = useState(cached?.manualDuration);
  const durationInvalid =
    manualDuration !== undefined &&
    manualDuration !== '' &&
    (!/^\d+$/.test(manualDuration) || !taskDurationLabel(Number(manualDuration)));
  const [manualSchedule, setManualSchedule] = useState(cached?.manualSchedule ?? null);
  const [manualPriority, setPriority] = useState(
    cached?.manualPriority ?? cached?.priority ?? null,
  );
  const [manualLabels, setLabels] = useState(cached?.manualLabels ?? cached?.labels ?? null);
  const [manualStatus, setStatus] = useState(cached?.manualStatus ?? cached?.status ?? null);
  const [manualRepeat, setManualRepeat] = useState(cached?.manualRepeat ?? null);
  const [baseProject, setSelectedProject] = useState(
    cached?.selectedProject ?? record?.project_id ?? defaults.project_id ?? projectId ?? '',
  );
  const [baseArea, setSelectedArea] = useState(
    cached?.selectedArea ?? record?.area_id ?? defaults.area_id ?? '',
  );
  const [baseSubject, setSelectedSubject] = useState(
    cached?.selectedSubject ?? initial.subject_id ?? '',
  );
  const [tableChoice, setSubjectTable] = useState('');
  const [keepLinks, setKeepLinks] = useState(false);
  const [subjectRows, setSubjectRows] = useState(null);
  const [subjectAttempt, setSubjectAttempt] = useState(0);
  const [selectedParent, setSelectedParent] = useState(
    cached?.selectedParent ?? initial.parent_id ?? '',
  );
  const [baseSection, setSelectedSection] = useState(
    cached?.selectedSection ?? initial.section_id ?? defaults.section_id ?? sectionId ?? '',
  );
  const [projectManual, setProjectManual] = useState(cached?.projectManual ?? false);
  const [sectionManual, setSectionManual] = useState(cached?.sectionManual ?? false);
  const [moveDescendants, setMoveDescendants] = useState(cached?.moveDescendants ?? false);
  const [selectedOption, setSelectedOption] = useState(null);
  const [toolbarHost, setToolbarHost] = useState(null);
  const [optionHost, setOptionHost] = useState(null);
  const [descriptionOpen, setDescriptionOpen] = useState(
    Boolean(cached?.description || initial.description),
  );
  const activeOption = mobileField && mobileField !== 'title' ? mobileField : selectedOption;
  const setActiveOption = (value) => {
    if (!mobileField) setSelectedOption(value);
  };
  const compact = mobileMode && !inline;
  const compactCreate = compact && !record;
  const desktopComposer = desktopMode && !mobileField;
  const desktopField = desktopMode && Boolean(mobileField);
  const propertyEditor = (compact || desktopField) && Boolean(mobileField);
  const editingContent = compact && mobileField === 'title';
  const inlineDescription = compactCreate || desktopComposer || editingContent;
  const keepAdding = useRef(false);
  const [statusDraft, setStatusDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const editorRef = useRef(null);
  const titleField = useRef(null);
  const titleHighlight = useRef(null);
  const composingTitle = useRef(false);
  // The textarea owns its text, caret and selection. Only its decorative
  // highlight follows scrolling, including layout changes without scroll events.
  useLayoutEffect(() => {
    syncTitleScroll(titleField.current, titleHighlight.current);
  });
  useLayoutEffect(() => {
    if (!window.ResizeObserver || !titleField.current) return;
    const observer = new window.ResizeObserver(() =>
      syncTitleScroll(titleField.current, titleHighlight.current),
    );
    observer.observe(titleField.current);
    if (titleHighlight.current) observer.observe(titleHighlight.current);
    return () => observer.disconnect();
  }, []);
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
  const temporalInput = useMemo(
    () => ({
      title,
      reference,
      enabled: !record,
      initial,
      manualSchedule,
      manualDueDate,
      manualRepeat,
      rejectedSpans,
      legacyLabels: !inline && !record,
      manualPriority,
      manualLabels,
      manualStatus,
      statuses: knownStatuses,
      knownLabels,
      scopeOptions: {
        projects,
        sections,
        scope: { project_id: baseProject, area_id: baseArea, subject_id: baseSubject },
        sectionId: baseSection,
        projectManual,
        sectionManual,
        parentId: selectedParent,
      },
    }),
    [
      title,
      reference,
      record,
      initial,
      manualSchedule,
      manualDueDate,
      manualRepeat,
      rejectedSpans,
      inline,
      manualPriority,
      manualLabels,
      manualStatus,
      knownStatuses,
      knownLabels,
      projects,
      sections,
      baseProject,
      baseSection,
      baseArea,
      baseSubject,
      selectedParent,
      projectManual,
      sectionManual,
    ],
  );
  const temporal = useMemo(() => resolveTemporalDraft(temporalInput), [temporalInput]);
  const {
    dueDate,
    scheduledAt,
    hasTime,
    recurrence,
    repeatText,
    repeatError,
    priority,
    labels,
    status,
  } = temporal;

  const selectedProject = temporal.projectId;
  const scope = projectCommandScope(temporalInput.scopeOptions.scope, selectedProject);
  const { area_id: selectedArea = '', subject_id: selectedSubject = '' } = scope;
  const subjectTables = taskSubjectCollections(catalog).filter(
    (table) => selectedArea && table.area_id === selectedArea,
  );
  const subjectTable =
    subjectTables.find((table) => table.id === tableChoice)?.id ||
    (subjectTables.length === 1 ? subjectTables[0].id : '');
  useEffect(() => {
    if (!subjectTable || activeOption !== 'project') return;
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
  }, [subjectTable, subjectAttempt, activeOption]);
  const currentSubjectRows = subjectRows?.table === subjectTable ? subjectRows : null;

  const selectedSection = temporal.sectionId;
  const eligibleSections = sections.filter((section) => sectionMatchesTaskScope(section, scope));
  const scopeChanged = Boolean(
    record &&
      ((selectedProject || null) !== (record.project_id || null) ||
        (selectedArea || null) !== (record.area_id || null) ||
        (selectedSubject || null) !== (initial.subject_id || null) ||
        (selectedSection || null) !== (initial.section_id || null)),
  );
  const canMoveTree = Boolean(record && !initial.parent_id && !selectedParent && scopeChanged);
  function changeScope(field, value) {
    const independent =
      field !== 'destination' &&
      keepLinks &&
      !taskLists.some((list) => list.id === value || list.id === selectedArea);
    const next = independent
      ? { ...scope, [field]: value }
      : {
          project_id: field === 'project_id' ? value : '',
          area_id:
            field === 'subject_id'
              ? selectedArea
              : field === 'area_id' || field === 'destination'
                ? value
                : '',
          subject_id: field === 'subject_id' ? value : '',
        };
    if (next.area_id !== selectedArea) setSubjectTable('');
    if (!independent) setKeepLinks(false);
    setSelectedProject(next.project_id);
    setSelectedArea(next.area_id);
    setSelectedSubject(next.subject_id);
    setProjectManual(true);
    setSectionManual(true);
    setSelectedSection(sectionAfterScopeChange(selectedSection, sections, next));
  }

  function chooseIntent(candidate, applied) {
    setTitleDraft((current) => ({
      ...current,
      rejectedSpans: applied
        ? [...current.rejectedSpans, candidate]
        : [
            ...current.rejectedSpans.filter((span) => !sameIntentSpan(span, candidate)),
            ...temporal.candidates.filter(
              (span) =>
                candidate.kind !== 'label' &&
                (span.kind === candidate.kind ||
                  (candidate.durationMinutes && span.kind === 'duration') ||
                  (candidate.kind === 'duration' && span.durationMinutes)) &&
                !sameIntentSpan(span, candidate),
            ),
          ],
    }));
    if (!applied) {
      if (candidate.kind === 'schedule') {
        setManualSchedule(null);
      } else if (candidate.kind === 'deadline') setManualDueDate(null);
      else if (candidate.kind === 'recurrence') {
        setManualRepeat(null);
        setManualSchedule(null);
      } else if (candidate.kind === 'priority') setPriority(null);
      else if (candidate.kind === 'status') setStatus(null);
      else if (candidate.kind === 'project') setProjectManual(false);
      else if (candidate.kind === 'section') setSectionManual(false);
      else if (candidate.kind === 'label' && manualLabels !== null) {
        setLabels(
          [
            ...new Set([
              ...labels
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean),
              candidate.value,
            ]),
          ].join(', '),
        );
      }
    }
  }
  const tail = inline || record ? null : /(?:^|\s)@([\p{L}\d_-]*)$/u.exec(title);
  const tailStart = tail ? title.length - tail[1].length - 1 : -1;
  const atTail =
    tail &&
    !literalRanges(title).some((range) => range.start <= tailStart && range.end > tailStart) &&
    !temporal.candidates.some(
      (candidate) =>
        candidate.end === title.length &&
        candidate.text.startsWith('@') &&
        candidate.status === 'valid',
    )
      ? tail
      : null;
  const scopeTail =
    !record && !selectedParent ? scopeSuggestions(title, { projects, sections, scope }) : null;
  const scopeOptions =
    scopeTail &&
    !literalRanges(title).some(
      (range) => range.start <= scopeTail.start && range.end > scopeTail.start,
    ) &&
    !temporal.applied.some(
      (candidate) => candidate.kind === scopeTail.kind && candidate.start === scopeTail.start,
    )
      ? scopeTail.options
      : [];
  function chooseDestination(option) {
    if (scopeTail.kind === 'project') setProjectManual(false);
    else setSectionManual(false);
    setTitle(title.slice(0, scopeTail.start) + option.text + ' ');
  }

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
      ...(files.length ? { files } : {}),
      manualDuration,
      manualDueDate,
      manualSchedule,
      rejectedSpans,
      intentReference: reference,
      manualPriority,
      manualLabels,
      manualStatus,
      manualRepeat,
      selectedProject: baseProject,
      selectedArea: baseArea,
      selectedSubject: baseSubject,
      selectedParent,
      selectedSection: baseSection,
      projectManual,
      sectionManual,
      moveDescendants,
    };
  }

  function close() {
    if (busy || onRetry) return;
    if (!record) shelveTask(defaults, snapshot());
    if (inline) draftCache.delete(draftKey);
    else if (record && !mobileField) draftCache.set(draftKey, snapshot());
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
      if (event.defaultPrevented || event.isComposing || composingTitle.current) return;
      if ((inline || embedded) && !editorRef.current?.contains(document.activeElement)) return;
      if (
        event.key === 'Escape' &&
        editorRef.current?.querySelector(
          '.mobile-create-tools [aria-expanded=true].action-menu-trigger',
        )
      )
        return;
      if (event.key === 'Escape' && activeOption && !mobileField) {
        setSelectedOption(null);
      } else if (event.key === 'Escape' && !busy && !onRetry) {
        event.preventDefault();
        closeRef.current();
      }
    };
    const handlePointerDown = (event) => {
      if (compact) return;
      if (!editorRef.current?.contains(event.target) && !busy && !onRetry) {
        if (inline) setSelectedOption(null);
        else if (embedded) return;
        else if (activeOption && !mobileField) setSelectedOption(null);
        else closeRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [busy, onRetry, activeOption, inline, mobileField, embedded, compact]);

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

  const temporalField = propertyEditor && ['date', 'schedule'].includes(mobileField);
  const temporalOpen = ['date', 'schedule'].includes(activeOption);

  function submit(event, pickerOverrides = null) {
    event?.preventDefault();
    const continueAdding = keepAdding.current;
    keepAdding.current = false;
    if (busy || submitDisabled || fileError || durationInvalid) return;
    if (error && onRetry) {
      onRetry();
      return;
    }
    if (temporalOpen && !pickerOverrides) return;
    const projected = pickerOverrides
      ? resolveTemporalDraft({ ...temporalInput, ...pickerOverrides })
      : temporal;
    if (projected.repeatError || !projected.submitAllowed) return;
    const {
      dueDate,
      scheduledAt,
      hasTime,
      priority,
      labels,
      status,
      estimateMinutes,
      repeat,
      recurrence,
    } = projected;
    const cleanTitle = projected.title;
    const data = {
      ...initial,
      ...changedParentFields(initial, selectedParent),
      description: description.trim() || null,
      due_date: dueDate || null,
      ...(scheduledAt ||
      initial.scheduled_at ||
      initial.scheduled_has_time ||
      (pickerOverrides?.manualSchedule ?? manualSchedule)
        ? { scheduled_at: scheduledAt || null, scheduled_has_time: Boolean(scheduledAt && hasTime) }
        : {}),
      priority,
      labels: labels || null,
      status: status.trim() || 'todo',
      ...(manualDuration !== undefined
        ? { estimate_minutes: manualDuration ? Number(manualDuration) : null }
        : estimateMinutes !== null
          ? { estimate_minutes: estimateMinutes }
          : {}),
      repeat: repeat.trim() || null,
      ...(recurrence || initial.recurrence ? { recurrence } : {}),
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
    if (!mobileField && (inline || record)) draftCache.set(draftKey, snapshot());
    setSelectedOption(null);
    onSubmit?.(
      {
        title: cleanTitle,
        ...(editingContent && description !== (initial.description ?? '')
          ? { descriptionChanged: true }
          : {}),
        data,
        project_id: selectedProject || null,
        area_id: selectedArea || null,
        section_id: selectedSection || null,
        moveTree: canMoveTree && moveDescendants,
        ...(mobileField === 'schedule' && Object.hasOwn(pickerOverrides || {}, 'manualRepeat')
          ? { temporalRepeat: true }
          : {}),
        ...(continueAdding && !record ? { keepAdding: true } : {}),
      },
      files,
    );
  }

  function dismissTemporalPicker() {
    if (temporalField) close();
    else {
      setSelectedOption(null);
      requestAnimationFrame(() => {
        // A click or keyboard shortcut may already have returned to the title.
        if (document.activeElement !== document.body) return;
        editorRef.current
          ?.querySelector('[data-task-option="' + activeOption + '"] > button')
          ?.focus({ preventScroll: true });
      });
    }
  }

  function acceptTemporalPicker(overrides) {
    if (busy || onRetry) return;
    if (temporalField) {
      submit(null, overrides);
      return;
    }
    if (Object.hasOwn(overrides, 'manualDueDate')) setManualDueDate(overrides.manualDueDate);
    if (Object.hasOwn(overrides, 'manualSchedule')) setManualSchedule(overrides.manualSchedule);
    if (Object.hasOwn(overrides, 'manualRepeat')) setManualRepeat(overrides.manualRepeat);
    dismissTemporalPicker();
  }

  const mobile = useMobileSheet(editorRef, {
    initialFocus:
      mobileField && mobileField !== 'title' ? '.mobile-field-cancel' : '#task-editor-title',
    enabled: !inline && !embedded,
    desktop: compact || desktopMode,
  });
  // Desktop quick add is intentionally nonmodal. Its autofocus can run before
  // the preceding Add menu releases focus, so finish the initial handoff here.
  useEffect(() => {
    const node = editorRef.current;
    if (
      !inline &&
      (!mobileField || mobileField === 'title') &&
      node &&
      !node.contains(document.activeElement)
    )
      node.querySelector('#task-editor-title')?.focus({ preventScroll: true });
  }, [inline, mobileField]);
  const statusValue = status && status !== 'todo' ? status : '';
  const priorityValue = priority !== 'normal' ? priority : '';
  const dateValue = dueDate ? shortDateLabel(dueDate) : '';
  const scheduledDay = scheduledAt ? dateKey(new Date(scheduledAt)) : '';
  const sectionName = sections.find((section) => section.id === selectedSection)?.title;
  const projectName = projects.find((project) => project.id === selectedProject)?.title;
  const areaName =
    (catalog.Area || []).find((area) => area.id === selectedArea)?.title ||
    taskLists.find((list) => list.id === selectedArea)?.title;
  const subjectName = currentSubjectRows?.items.find((row) => row.id === selectedSubject)?.title;
  const destinationName =
    projectName ||
    subjectName ||
    (selectedProject
      ? 'Project'
      : areaName || (selectedArea ? 'Area' : selectedSubject ? 'Subject' : 'Inbox'));
  useEffect(() => {
    if (!embedded || !desktopField || mobileField === 'title') return;
    const frame = requestAnimationFrame(() => {
      const node = editorRef.current;
      const fields = [
        ...(node?.querySelectorAll(
          '.mobile-option-host textarea, .mobile-option-host input:not([type="checkbox"]), .mobile-option-host button:not(:disabled)',
        ) || []),
      ];
      fields.find((element) => element.getClientRects().length)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [embedded, desktopField, mobileField, optionHost]);
  const fieldLabel = {
    title: 'Task name',
    description: 'Description',
    date: 'Deadline',
    schedule: 'Scheduled',
    duration: 'Duration',
    priority: 'Priority',
    project: 'Move to',
    section: 'Section',
    parent: 'Parent task',
    status: 'Status',
    labels: 'Labels',
    repeat: 'Repeat',
  }[mobileField];
  const confirmOption = () => editorRef.current?.requestSubmit();
  // Moving scope and choosing its compatible destination section are one
  // transaction, including an explicit opt-in subtree move.
  const sectionChoice = (
    <div className="task-editor-fields">
      <div className="quick-add-menu-label">
        Section
        <TaskChoiceSelect
          mobile={compact || desktopMode}
          aria-label="Section"
          value={selectedSection}
          onValueChange={(value) => {
            setSelectedProject(selectedProject);
            setProjectManual(true);
            setSectionManual(true);
            setSelectedSection(value);
          }}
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
        </TaskChoiceSelect>
      </div>
    </div>
  );

  function toggleDescription() {
    flushSync(() => setDescriptionOpen(!descriptionOpen));
    const field = descriptionOpen
      ? titleField.current
      : editorRef.current?.querySelector('.mobile-inline-description textarea');
    field?.focus();
  }

  function chooseFiles(event) {
    const chosen = Array.from(event.target.files);
    event.target.value = '';
    if (!chosen.length) return;
    const issue = chosen.map(attachmentFileError).find(Boolean);
    setFileError(issue || '');
    if (!issue) setFiles((previous) => [...previous, ...chosen]);
  }

  const scheduleTone = dueTone(scheduledDay);
  const scheduleLabel = ['today', 'tomorrow'].includes(scheduleTone)
    ? dueLabel(scheduledDay)
    : scheduledDay
      ? shortDateLabel(scheduledDay)
      : '';
  const form = (
    <form
      ref={editorRef}
      className={
        'task-editor quick-add' +
        (inline ? ' inline-task-add unified-composer' : '') +
        (compact ? ' mobile-task-composer' : '') +
        (compactCreate ? ' mobile-quick-create' : '') +
        (propertyEditor ? ' mobile-task-field' : '') +
        (compact && activeOption ? ' mobile-option-open' : '') +
        (desktopComposer ? ' desktop-task-composer' : '') +
        (desktopField ? ' desktop-task-field' : '') +
        (embedded ? ' embedded-task-editor' : '')
      }
      data-mobile-field={compact && propertyEditor ? mobileField : undefined}
      data-desktop-field={desktopField ? mobileField : undefined}
      onSubmit={submit}
      role={inline || embedded ? undefined : 'dialog'}
      aria-modal={inline || embedded ? undefined : compact || mobile || desktopMode}
      aria-label={
        embedded
          ? record
            ? 'Edit ' + fieldLabel
            : 'Add subtask'
          : inline
            ? record
              ? 'Edit task inline'
              : 'Quick add task'
            : record
              ? 'Edit task'
              : 'Create task'
      }
    >
      {compact && (
        <SheetGrabber
          panel={editorRef}
          disabled={busy || Boolean(onRetry)}
          onDismiss={() => {
            if (activeOption && !mobileField) setSelectedOption(null);
            else close();
          }}
        />
      )}
      {propertyEditor && !desktopField && !temporalField && (
        <div className="mobile-field-header">
          <button
            type="button"
            className="mobile-field-cancel"
            disabled={busy || Boolean(onRetry)}
            onClick={close}
          >
            Cancel
          </button>
          <strong>{fieldLabel}</strong>
        </div>
      )}
      {!inline && !compact && !desktopMode && (
        <div className={'mobile-task-heading' + (record ? ' inspector-heading' : '')}>
          {record ? 'Edit task' : 'New task'}
        </div>
      )}
      <fieldset className="composer-fields" disabled={busy || Boolean(onRetry)}>
        <MobileTaskOptions.Provider
          value={
            compact || desktopField
              ? { host: optionHost, onDone: propertyEditor ? confirmOption : null }
              : null
          }
        >
          <div className="quick-add-title-wrap">
            <div className="quick-add-highlight" aria-hidden="true" ref={titleHighlight}>
              <IntentHighlight title={title} applied={temporal.applied} />
              {title.endsWith('\n') ? '\u200b' : null}
            </div>
            <textarea
              ref={titleField}
              id={titleId}
              autoFocus={(inline || !mobile) && (!mobileField || mobileField === 'title')}
              enterKeyHint="done"
              rows="1"
              value={title}
              onScroll={(event) => syncTitleScroll(event.currentTarget, titleHighlight.current)}
              onCompositionStart={() => {
                composingTitle.current = true;
              }}
              onCompositionEnd={() => {
                composingTitle.current = false;
              }}
              onBlur={() => {
                composingTitle.current = false;
              }}
              onChange={(event) => {
                setTitle(event.target.value);
                setSelectedOption(null);
              }}
              onKeyDown={(event) => {
                if (
                  composingTitle.current ||
                  event.nativeEvent?.isComposing ||
                  event.nativeEvent?.keyCode === 229
                )
                  return;
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  scopeOptions.length
                ) {
                  event.preventDefault();
                  if (scopeOptions.length === 1) chooseDestination(scopeOptions[0]);
                  return;
                }
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  atTail &&
                  (matchingStatuses.length || matchingLabels.length)
                ) {
                  event.preventDefault();
                  // A status/label name collision is an explicit choice, not
                  // permission to apply the first matching suggestion.
                  if (matchingStatuses.length + matchingLabels.length === 1) {
                    if (matchingStatuses[0]) chooseStatus(matchingStatuses[0]);
                    else chooseLabel(matchingLabels[0]);
                  }
                  return;
                }
                if (
                  desktopComposer &&
                  event.key === 'ArrowDown' &&
                  !event.shiftKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.altKey &&
                  event.currentTarget.selectionStart === event.currentTarget.value.length &&
                  event.currentTarget.selectionEnd === event.currentTarget.value.length
                ) {
                  if (!descriptionOpen) {
                    event.preventDefault();
                    setDescriptionOpen(true);
                    requestAnimationFrame(() =>
                      editorRef.current?.querySelector('[aria-label="Description"]')?.focus(),
                    );
                    return;
                  }
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  keepAdding.current =
                    desktopComposer && inline && !record && !event.ctrlKey && !event.metaKey;
                  event.currentTarget.form.requestSubmit();
                }
              }}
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
          {scopeOptions.length > 0 && (
            <div
              className="quick-add-suggestions"
              role="listbox"
              aria-label="Destination suggestions"
            >
              {scopeOptions.map((option) => (
                <button
                  type="button"
                  role="option"
                  aria-selected="false"
                  key={option.id}
                  onClick={() => chooseDestination(option)}
                >
                  {scopeTail.kind === 'project' ? (
                    <FolderKanban size={14} />
                  ) : (
                    <ListTree size={14} />
                  )}
                  {option.title}
                </button>
              ))}
            </div>
          )}
          <SmartIntentPreview
            candidates={temporal.candidates}
            applied={temporal.applied}
            diagnostics={temporal.diagnostics}
            onChoose={chooseIntent}
          />
          {inlineDescription && (!compactCreate || descriptionOpen) && (
            <div className="mobile-inline-description">
              {descriptionOpen || editingContent ? (
                <textarea
                  aria-label="Description"
                  placeholder="Description"
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              ) : (
                <button
                  type="button"
                  className="mobile-description-toggle"
                  onClick={() => {
                    setDescriptionOpen(true);
                    if (desktopComposer)
                      requestAnimationFrame(() =>
                        editorRef.current
                          ?.querySelector('textarea[aria-label="Description"]')
                          ?.focus(),
                      );
                  }}
                >
                  <AlignLeft size={16} aria-hidden="true" /> Description
                </button>
              )}
            </div>
          )}
          {allowAttachments && !activeOption && (
            <TaskDraftFiles
              files={files}
              upload={upload}
              busy={busy}
              onRemove={(index) => setFiles((previous) => previous.filter((_, i) => i !== index))}
            />
          )}
          <TaskToolbar mobile={compactCreate} host={toolbarHost}>
            {allowAttachments && !compactCreate && (
              <button
                type="button"
                className="quick-add-tool"
                onClick={() => fileInput.current.click()}
              >
                <Paperclip size={16} aria-hidden="true" /> Attachment
              </button>
            )}
            <OptionButton
              id="date"
              customHeading
              label="Deadline"
              value={dateValue}
              icon={Target}
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <TemporalPicker
                kind="deadline"
                reference={reference}
                taskRecords={taskRecords}
                excludeId={record?.id}
                compact={compact}
                project={(overrides) => resolveTemporalDraft({ ...temporalInput, ...overrides })}
                onCancel={dismissTemporalPicker}
                onConfirm={acceptTemporalPicker}
                busy={busy}
              />
            </OptionButton>
            <OptionButton
              id="schedule"
              customHeading
              label="Scheduled"
              tone={scheduleTone}
              value={
                scheduledDay ? scheduleLabel + (hasTime ? ' ' + clockLabel(scheduledAt) : '') : ''
              }
              icon={CalendarDays}
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <TemporalPicker
                kind="schedule"
                reference={reference}
                taskRecords={taskRecords}
                excludeId={record?.id}
                compact={compact}
                project={(overrides) => resolveTemporalDraft({ ...temporalInput, ...overrides })}
                onCancel={dismissTemporalPicker}
                onConfirm={acceptTemporalPicker}
                busy={busy}
              />
            </OptionButton>
            <OptionButton
              id="duration"
              label="Duration"
              icon={Timer}
              value={
                durationInvalid
                  ? 'Invalid'
                  : taskDurationLabel(Number(manualDuration ?? temporal.estimateMinutes))
              }
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <DurationPicker
                start={hasTime ? scheduledAt : null}
                minutes={manualDuration ?? (temporal.estimateMinutes || '')}
                onChange={setDuration}
                invalid={durationInvalid}
              />
            </OptionButton>
            <OptionButton
              id="priority"
              label="Priority"
              tone={priorityValue || undefined}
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
                    aria-pressed={priority === item.value}
                    onClick={() => {
                      setPriority(item.value);
                      setActiveOption(null);
                    }}
                  >
                    {compact || desktopMode ? <Flag size={17} aria-hidden="true" /> : <i />}
                    <span>{item.label}</span>
                    {priority === item.value && <b aria-hidden="true">✓</b>}
                  </button>
                ))}
              </div>
            </OptionButton>
            <OptionButton
              id="project"
              label="Project"
              value={
                selectedProject ||
                selectedArea ||
                selectedSubject ||
                desktopComposer ||
                compactCreate
                  ? destinationName
                  : ''
              }
              icon={FolderKanban}
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <div className="task-destinations">
                {[{ id: '', title: 'Inbox' }, ...taskLists].map((list) => (
                  <button
                    type="button"
                    className="ghost-button"
                    key={list.id}
                    aria-pressed={!selectedProject && !selectedSubject && selectedArea === list.id}
                    onClick={() => changeScope('destination', list.id)}
                  >
                    {list.title}
                  </button>
                ))}
              </div>
              <div className="quick-add-menu-label">
                Project
                <TaskChoiceSelect
                  mobile={compact || desktopMode}
                  aria-label="Project"
                  value={selectedProject}
                  onValueChange={(value) => changeScope('project_id', value)}
                >
                  {(keepLinks || !(compact || desktopMode)) && (
                    <option value="">{keepLinks ? 'No project' : 'Choose project'}</option>
                  )}
                  {selectedProject &&
                    !projects.some((project) => project.id === selectedProject) && (
                      <option value={selectedProject}>Current project</option>
                    )}
                  {projects.map((project) => (
                    <option value={project.id} key={project.id}>
                      {project.title}
                    </option>
                  ))}
                </TaskChoiceSelect>
              </div>
              <div className="quick-add-menu-label">
                Area
                <TaskChoiceSelect
                  mobile={compact || desktopMode}
                  aria-label="Area"
                  searchable={(catalog.Area || []).length > 8}
                  value={selectedArea}
                  onValueChange={(value) => changeScope('area_id', value)}
                >
                  {(keepLinks || !(compact || desktopMode)) && (
                    <option value="">{keepLinks ? 'No area' : 'Choose area'}</option>
                  )}
                  {selectedArea &&
                    !taskLists.some((list) => list.id === selectedArea) &&
                    !(catalog.Area || []).some((area) => area.id === selectedArea) && (
                      <option value={selectedArea}>{areaName || 'Current area'}</option>
                    )}
                  {(catalog.Area || [])
                    .filter(
                      (area) => !area.archived_at && !taskLists.some((list) => list.id === area.id),
                    )
                    .map((area) => (
                      <option value={area.id} key={area.id}>
                        {area.title}
                      </option>
                    ))}
                </TaskChoiceSelect>
              </div>
              {subjectTables.length > 1 && (
                <div className="quick-add-menu-label">
                  Subject collection
                  <TaskChoiceSelect
                    mobile={compact || desktopMode}
                    aria-label="Subject collection"
                    searchable={subjectTables.length > 8}
                    value={subjectTable}
                    onValueChange={(value) => setSubjectTable(value)}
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
                  </TaskChoiceSelect>
                </div>
              )}
              {subjectTable && (
                <div className="quick-add-menu-label">
                  Subject
                  <TaskChoiceSelect
                    mobile={compact || desktopMode}
                    aria-label="Subject"
                    searchable={currentSubjectRows?.items.length > 8}
                    value={selectedSubject}
                    onValueChange={(value) => changeScope('subject_id', value)}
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
                  </TaskChoiceSelect>
                </div>
              )}
              {subjectTable && !currentSubjectRows && (
                <div className="ui-local-loading">
                  <Spinner label="Loading subjects" />
                </div>
              )}
              {currentSubjectRows?.partial && (
                <p className="planning-caption">Subject list is partial.</p>
              )}
              {currentSubjectRows?.error && (
                <button type="button" onClick={() => setSubjectAttempt((value) => value + 1)}>
                  Retry subjects
                </button>
              )}
              {propertyEditor && mobileField === 'project' && sectionChoice}
              {record &&
                (record.area_id || record.project_id || initial.subject_id) &&
                !taskLists.some((list) => list.id === selectedArea) && (
                  <label className="task-preserve-links">
                    <input
                      type="checkbox"
                      checked={keepLinks}
                      onChange={(event) => setKeepLinks(event.target.checked)}
                    />
                    Keep other links
                  </label>
                )}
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
              {sectionChoice}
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
                  mobile={compact || desktopMode}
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
                    aria-pressed={
                      compact || desktopMode
                        ? labels
                            .split(',')
                            .map((item) => item.trim())
                            .includes(label)
                        : undefined
                    }
                    onClick={() => {
                      const selected = labels
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean);
                      if ((compact || desktopMode) && selected.includes(label))
                        setLabels(selected.filter((item) => item !== label).join(', '));
                      else addLabel(label);
                    }}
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
              value={repeatText}
              icon={Repeat2}
              prefix={prefix}
              activeOption={activeOption}
              setActiveOption={setActiveOption}
            >
              <label className="quick-add-menu-label">
                Repeat
                <input
                  value={repeatText}
                  onChange={(event) => setManualRepeat(event.target.value)}
                  placeholder="Daily, weekly, каждый день"
                  maxLength={300}
                />
              </label>
              {recurrence && (
                <p className="planning-caption">
                  The schedule shows this occurrence. Moving it does not change the repeat rule.
                </p>
              )}
              {repeatText && (
                <div className="quick-add-choice-row">
                  <button type="button" onClick={() => setManualRepeat('')}>
                    Clear repeat
                  </button>
                </div>
              )}
            </OptionButton>
            {!inlineDescription && (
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
            )}
          </TaskToolbar>
          {(compact || desktopField) && <div className="mobile-option-host" ref={setOptionHost} />}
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
        </MobileTaskOptions.Provider>
      </fieldset>
      {allowAttachments && (
        <input
          type="file"
          hidden
          multiple
          ref={fileInput}
          aria-label="Task attachment files"
          disabled={busy || Boolean(onRetry)}
          onChange={chooseFiles}
        />
      )}
      {fileError && (
        <div className="task-editor-error" role="alert">
          {fileError}
          <button type="button" className="ghost-button" onClick={() => setFileError('')}>
            Dismiss
          </button>
        </div>
      )}
      {repeatError && !temporalOpen && (
        <p className="task-editor-error" role="alert">
          {repeatError}
        </p>
      )}
      {error && (
        <p className="task-editor-error" role="alert">
          {error}
        </p>
      )}
      <div
        className={
          'quick-add-footer' + (temporalField && !onRetry ? ' temporal-footer-hidden' : '')
        }
      >
        {compactCreate && !onRetry ? (
          <fieldset className="mobile-create-tools" disabled={busy}>
            {allowAttachments ? (
              <PopoverActionMenu
                variant="system"
                label="Add to task"
                disabled={busy}
                triggerIcon={Plus}
                actions={[
                  {
                    label: descriptionOpen ? 'Hide description' : 'Description',
                    icon: AlignLeft,
                    onSelect: toggleDescription,
                  },
                  {
                    label: 'Attachment',
                    icon: Paperclip,
                    onSelect: () => fileInput.current.click(),
                  },
                ]}
              />
            ) : (
              <button
                type="button"
                className="description-switch"
                aria-expanded={descriptionOpen}
                aria-label={descriptionOpen ? 'Hide description' : 'Description'}
                onClick={toggleDescription}
              >
                {descriptionOpen ? (
                  <Minus size={22} />
                ) : description ? (
                  <AlignLeft size={19} />
                ) : (
                  <Plus size={23} />
                )}
              </button>
            )}
            <div className="mobile-tools-host" ref={setToolbarHost} />
          </fieldset>
        ) : onRetry ? (
          <span>{destinationName}</span>
        ) : null}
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
        {onFinishUploads && (
          <button type="button" className="composer-cancel" onClick={onFinishUploads}>
            Skip remaining
          </button>
        )}
        {(inline || desktopMode) && !upload && (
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
          aria-label={
            onRetry
              ? retryLabel
              : record
                ? propertyEditor && mobileField !== 'title'
                  ? 'Done'
                  : 'Save'
                : 'Add task'
          }
          aria-busy={spinning || undefined}
          disabled={
            busy ||
            submitDisabled ||
            Boolean(fileError) ||
            durationInvalid ||
            Boolean(repeatError) ||
            (!temporal.submitAllowed && !onRetry)
          }
        >
          <BusyContent busy={spinning}>
            {compactCreate && !onRetry ? (
              <>
                <ArrowUp size={21} aria-hidden="true" />
                <span className="mobile-visually-hidden">Add task</span>
              </>
            ) : onRetry ? (
              retryLabel
            ) : record ? (
              propertyEditor && mobileField !== 'title' ? (
                'Done'
              ) : (
                'Save'
              )
            ) : (
              'Add task'
            )}
          </BusyContent>
        </button>
      </div>
    </form>
  );
  return inline || embedded ? (
    form
  ) : (
    <div
      className={
        'task-editor-backdrop' +
        (record ? ' task-inspector-backdrop' : '') +
        (desktopMode ? ' desktop-task-create-backdrop' : '')
      }
      onClick={(event) => {
        if (!compact || event.target !== event.currentTarget || busy || onRetry) return;
        if (activeOption && !mobileField) setSelectedOption(null);
        else close();
      }}
    >
      {form}
    </div>
  );
}
