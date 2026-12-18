import { ChoiceParameter } from './Parameters.jsx';
import { FolderKanban, ListChecks } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Attachments } from '../attachments/Attachments.jsx';
import { isMonthly } from '../../../domain/finance.mjs';
import { balanceTitle, balanceAmount, isBalance } from '../../pages/finance/balance.mjs';
import { BalanceFields, MoneyFields, primaryMoneyFields } from './MoneyFields.jsx';
import { HabitFields } from '../../pages/habits/HabitFields.jsx';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { api, mutationKey, isUnknownOutcome } from '../../shared/api/client.mjs';
import { kindLabels, moneyKinds } from '../../shared/config/record-labels.mjs';
import { LayoutEditor } from '../dynamic-workspace/LayoutEditor.jsx';
import { calendarBounds, validateLayout, majorToMinor, minorToMajorInput } from '../../config.mjs';
import { financeDraft } from '../../pages/finance/finance-intent.mjs';
import { intentReference } from '../task-editor/model/temporal-draft.mjs';
import { parseTaskIntent } from '../../task-intent.mjs';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { RecordField as Field, ScopeSelect } from './RecordField.jsx';
import { CollectionFieldsEditor } from './CollectionFieldsEditor.jsx';
import { checkedFields } from '../../pages/collections/collection-model.mjs';
import { readOnlyRecordKinds } from '../../shared/config/record-kinds.mjs';
import { isInvalidDatetimeDraft } from '../../shared/lib/planning-dates.mjs';
import { projectParentOptions } from '../workspace-navigation/project-tree.mjs';
import { AppearancePicker } from './AppearancePicker.jsx';
import { supportsAppearance } from '../../../domain/appearance.mjs';
import { listForRoute } from '../../../domain/task-lists.mjs';
import { ProjectEditor } from './ProjectEditor.jsx';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';

export function RecordEditor({
  kind,
  record,
  schema,
  catalog,
  collection,
  defaults = {},
  taskRecords = [],
  isStudySubject = false,
  accessPaused = false,
  onCheckAccess,
  onClose,
  onSaved,
  onRefresh,
}) {
  const definition =
    kind === 'CollectionRecord'
      ? Object.fromEntries(
          (collection?.data?.fields || [])
            .filter(
              (field) =>
                !isStudySubject ||
                !(
                  field.type === 'text' &&
                  (field.key === 'notes' ||
                    /^(notes?|заметки?|примечания)$/iu.test(field.label?.trim() || ''))
                ),
            )
            .map((field) => [field.key, field]),
        )
      : schema?.system?.[kind] || {};
  const initial = useMemo(() => record?.data ?? defaults.data ?? {}, [record, defaults.data]);
  const balance = kind === 'Metric' && (record ? isBalance(record) : Boolean(defaults.balanceKey));
  const editorLabel = balance
    ? balanceTitle
    : kind === 'Routine' && initial.habit
      ? 'Habit'
      : kindLabels[kind] || kind;
  const readOnly = readOnlyRecordKinds.has(kind);
  const hasArea = [
    'Project',
    'Goal',
    'WorkspacePage',
    'Collection',
    'JournalEntry',
    ...moneyKinds,
    'Event',
  ].includes(kind);
  const initialArea = record?.area_id ?? defaults.area_id ?? '';
  const [areaId, setAreaId] = useState(initialArea);
  const hasProject = ['Project', 'JournalEntry', 'Event', ...moneyKinds].includes(kind);
  const initialProject = record?.project_id ?? defaults.project_id ?? '';
  const [projectId, setProjectId] = useState(initialProject);
  const projectOptions =
    kind === 'Project'
      ? projectParentOptions(catalog?.Project || [], record?.id)
      : (catalog?.Project || []).filter((item) => !item.archived_at);
  const [title, setTitle] = useState(balance ? balanceTitle : record?.title || '');
  const [rawData, setData] = useState({ ...initial });
  const isMoney = moneyKinds.has(kind);
  const [reference] = useState(() => (isMoney ? intentReference() : null));
  const [phrase, setPhrase] = useState(null);
  const [manual, setManual] = useState({});
  const finance = useMemo(
    () =>
      isMoney
        ? financeDraft({
            title: record?.title === title ? '' : title,
            data: rawData,
            initial,
            editing: Boolean(record),
            manual,
            phrase,
            reference,
          })
        : null,
    [title, rawData, manual, phrase, reference, isMoney, initial, record],
  );
  const data = finance?.values ?? rawData;
  const monthly = kind === 'FinancePlan' && isMonthly(data.plan_type);
  const [fieldsText, setFieldsText] = useState(
    JSON.stringify(initial.fields || [{ key: 'name', label: 'Name', type: 'text' }], null, 2),
  );
  const [layoutText, setLayoutText] = useState(JSON.stringify(initial.layout || [], null, 2));
  const layoutKinds = useMemo(() => Object.keys(schema?.system || {}), [schema]);
  const [saving, setSaving] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(!isMoney);
  const [error, setError] = useState('');
  const [intentOpen, setIntentOpen] = useState(false);
  const [retry, setRetry] = useState(false);
  const pending = useRef(null);
  const inFlight = useRef(false);
  const modal = useRef(null);
  const saveButton = useRef(null);
  useEffect(() => {
    if (retry && !saving) saveButton.current?.focus();
  }, [retry, saving]);
  useMobileSheet(modal, {
    enabled: !accessPaused,
    desktop: true,
    initialFocus: readOnly
      ? '.modal-close'
      : record?.archived_at
        ? '.danger-button'
        : '.record-editor-fields input, .record-editor-fields textarea',
    onEscape: () => {
      if (!inFlight.current && !pending.current) onClose();
    },
  });
  async function submit(op, args) {
    if (readOnly || inFlight.current || (pending.current && pending.current.op !== op)) return;
    inFlight.current = true;
    const request = pending.current ?? { op, args };
    pending.current = request;
    setSaving(true);
    setError('');
    try {
      const result = await api(request.op, request.args);
      pending.current = null;
      setRetry(false);
      onSaved(result.record ?? record);
    } catch (error) {
      const uncertain = isUnknownOutcome(error);
      if (!uncertain) pending.current = null;
      if (error.code === 'REVISION_CONFLICT' || (balance && error.code === 'IDEMPOTENCY_CONFLICT'))
        onRefresh?.();
      setRetry(uncertain);
      setError(
        uncertain
          ? 'Result unknown. Retry sends the same request.'
          : balance && error.code === 'IDEMPOTENCY_CONFLICT'
            ? 'Balance already added. Close this form and open the latest balance.'
            : error.code === 'REVISION_CONFLICT'
              ? 'REVISION_CONFLICT: This record changed elsewhere. Review your draft, then reopen the latest revision.'
              : (error.code ?? error.message),
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  const updateTitle = (value) => {
    setTitle(value);
    setIntentOpen(kind === 'Task' && /(?:^|\s)@$/.test(value));
  };
  const addIntentToken = (token, isStatus) => {
    setTitle((value) => value.replace(/@\s*$/, '') + (isStatus ? '' : ' @' + token));
    if (isStatus) setData((current) => ({ ...current, status: token }));
    setIntentOpen(false);
  };
  const fields = Object.entries(definition).filter(
    ([key]) =>
      !(
        (kind !== 'CollectionRecord' && ['layout', 'fields'].includes(key)) ||
        (kind === 'Task' && ['routine_id', 'routine_date'].includes(key)) ||
        (kind === 'Routine' &&
          (key === 'habit' ? !data.habit : data.habit && ['cadence', 'next_date'].includes(key))) ||
        (kind === 'Capture' && key === 'status') ||
        (kind === 'AutomationRun' && key === 'finished_at')
      ),
  );
  const detailFields = fields.filter(
    ([key]) =>
      (!supportsAppearance(kind) || !['icon', 'color'].includes(key)) &&
      !(isMoney && primaryMoneyFields.has(key)) &&
      !(kind === 'JournalEntry' && key === 'body') &&
      !(kind === 'Area' && key === 'workspace_page_id' && !record?.data?.workspace_page_id) &&
      !(
        kind === 'Area' &&
        key === 'subject_collection_id' &&
        !data[key] &&
        data.area_view !== 'study'
      ),
  );
  const setField = (key, value) => {
    if (isMoney) setManual((previous) => ({ ...previous, [key]: true }));
    setData((current) => ({ ...current, [key]: value }));
  };
  const save = () => {
    if (inFlight.current) return;
    if (pending.current?.op === 'capture_transfer') {
      void transfer();
      return;
    }
    if (pending.current) {
      void submit(pending.current.op, pending.current.args);
      return;
    }
    if (readOnly || record?.archived_at) return;
    if (kind === 'Goal' && (!areaId || listForRoute('area:' + areaId))) {
      setError('Choose an area for this goal.');
      return;
    }
    if (!title.trim() && kind !== 'Capture') {
      setError('A title is required');
      return;
    }
    if (
      fields.some(([key, field]) => field.type === 'datetime' && isInvalidDatetimeDraft(data[key]))
    ) {
      setError('This local time is unavailable. Choose another time.');
      return;
    }
    if (
      kind === 'Event' &&
      (!data.start || (data.end && Date.parse(data.end) <= Date.parse(data.start)))
    ) {
      setError('Enter a start time and an end time after the start.');
      return;
    }
    if (
      isStudySubject &&
      ['points', 'maximum'].some(
        (key) => data[key] !== initial[key] && typeof data[key] === 'number' && data[key] < 0,
      )
    ) {
      setError('Points and maximum cannot be negative.');
      return;
    }
    const payload = {};
    for (const [key] of fields)
      if (
        Object.hasOwn(data, key) &&
        (!record || JSON.stringify(initial[key]) !== JSON.stringify(data[key]))
      )
        payload[key] = data[key];
    if (balance) {
      try {
        payload.value = balanceAmount(data.value, data.unit).value;
        payload.date = calendarBounds().today;
      } catch {
        setError('Enter a valid balance and currency.');
        return;
      }
    }
    // New notes open the actual document after confirmation. Preserve an
    // explicitly provided initial body; metadata edits never rewrite it.
    if (kind === 'JournalEntry' && !record && !Object.hasOwn(payload, 'body')) payload.body = '';
    const intent = kind === 'Task' ? parseTaskIntent(title.trim()) : { title: title.trim() };
    if (kind === 'Task') {
      if (intent.due_date && !payload.due_date) payload.due_date = intent.due_date;
      if (intent.repeat && !payload.repeat) payload.repeat = intent.repeat;
      if (intent.labels && !payload.labels) payload.labels = intent.labels;
      if (intent.status && !payload.status) payload.status = intent.status;
    }
    if (finance?.issue) {
      setError(finance.issue);
      return;
    }
    if (finance && title !== record?.title)
      intent.title =
        finance.name || (kind === 'Income' ? 'Income' : kind === 'Expense' ? 'Expense' : 'Payment');
    if (kind === 'FinancePlan' && !data.plan_type) {
      setError('Select a plan type.');
      return;
    }
    if (isMoney) {
      if ((kind !== 'FinancePlan' || monthly) && !data.date) {
        setError('Choose a date.');
        return;
      }
      if (!data.amount_minor || !/^[A-Z]{3}$/.test(data.currency || '')) {
        setError('Enter an amount and a three-letter currency code.');
        return;
      }
      if (record && data.currency !== initial.currency && typeof data.amount_minor === 'number')
        payload.amount_minor = minorToMajorInput(data.amount_minor, initial.currency);
    }
    if (typeof payload.amount_minor === 'string')
      try {
        payload.amount_minor = majorToMinor(
          payload.amount_minor,
          String(data.currency ?? '')
            .trim()
            .toUpperCase(),
        );
      } catch {
        setError('Enter an amount and a currency code.');
        return;
      }
    if (kind === 'Capture' && !record) payload.status = 'new';
    if (kind === 'Collection')
      try {
        const parsed = checkedFields(fieldsText, record?.data?.fields || []);
        if (!record || JSON.stringify(parsed) !== JSON.stringify(initial.fields))
          payload.fields = parsed;
      } catch (caught) {
        setError(
          caught.lifeosCode === 'SCHEMA_CONFLICT'
            ? 'Existing field keys, types and options cannot be removed or changed. Add a new field instead.'
            : 'Invalid field definitions. Check keys, labels, types, targets and options.',
        );
        return;
      }
    if (kind === 'WorkspacePage') {
      try {
        const layout = JSON.parse(layoutText);
        validateLayout(layout, Object.keys(schema?.system || {}));
        if (!record || JSON.stringify(layout) !== JSON.stringify(initial.layout))
          payload.layout = layout;
      } catch (caught) {
        setError(
          caught.field ? 'Invalid layout: ' + caught.field : 'Enter a valid page layout JSON array',
        );
        return;
      }
    }
    const name =
      intent.title ||
      String(data.body || '')
        .trim()
        .slice(0, 100);
    if (
      record &&
      name === record.title &&
      !Object.keys(payload).length &&
      (!hasArea || areaId === initialArea) &&
      (!hasProject || projectId === initialProject)
    ) {
      onClose();
      return;
    }
    const args = record
      ? {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: mutationKey(),
          title: name,
          data: payload,
          ...(hasArea && areaId !== initialArea ? { area_id: areaId || null } : {}),
          ...(hasProject && projectId !== initialProject ? { project_id: projectId || null } : {}),
        }
      : {
          kind,
          title: name,
          mutation_key: balance ? defaults.balanceKey : mutationKey(),
          data: payload,
          ...(hasArea
            ? areaId
              ? { area_id: areaId }
              : {}
            : defaults.area_id
              ? { area_id: defaults.area_id }
              : {}),
          ...(hasProject
            ? projectId
              ? { project_id: projectId }
              : {}
            : defaults.project_id
              ? { project_id: defaults.project_id }
              : {}),
          ...(kind === 'CollectionRecord' ? { collection_id: collection.id } : {}),
        };
    void submit(record ? 'update' : 'create', args);
  };
  const transfer = async () => {
    if (
      kind !== 'Capture' ||
      !record ||
      record.archived_at ||
      record.data.status === 'processed' ||
      inFlight.current ||
      (pending.current && pending.current.op !== 'capture_transfer')
    )
      return;
    if (!pending.current) {
      const body = record.data.body;
      pending.current = {
        op: 'capture_transfer',
        createArgs: {
          kind: 'Task',
          title: record.title,
          mutation_key: 'capture_task_' + record.id,
          area_id: record.area_id,
          project_id: record.project_id,
          data: {
            status: 'todo',
            description: body.slice(0, 8000),
            ...(body.length > 8000 ? { notes: body.slice(8000) } : {}),
          },
        },
        archiveArgs: {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: 'capture_archive_' + record.id + '_' + record.revision,
        },
        created: null,
      };
    }
    const request = pending.current;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      if (!request.created) {
        const created = await api('create', request.createArgs);
        request.created = created.record;
      }
      const archived = await api('archive', request.archiveArgs);
      pending.current = null;
      setRetry(false);
      onSaved(archived.record, [request.created, archived.record]);
    } catch (caught) {
      const unknown = isUnknownOutcome(caught);
      if (!unknown) pending.current = null;
      setRetry(unknown);
      setError(
        request.created
          ? 'Task created; capture archive ' +
              (unknown
                ? 'not confirmed. Retry the original archive request.'
                : 'failed (' + (caught.code || 'error') + '). Review both records.')
          : unknown
            ? 'Task creation not confirmed. Retry the original request.'
            : caught.code || 'Could not transfer capture',
      );
      onRefresh?.();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const archive = () => {
    if (
      !record ||
      readOnly ||
      inFlight.current ||
      pending.current ||
      !confirm(
        record.archived_at
          ? 'Restore this record? Related records are unchanged.'
          : 'Archive this record? Related records are preserved.',
      )
    )
      return;
    void submit(record.archived_at ? 'restore' : 'archive', {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: mutationKey(),
    });
  };
  // Keep the draft and any exact retry in React state, outside the DOM.
  if (accessPaused)
    return (
      <div className="notice" role="status">
        <span>Editing paused. Unlock the folder to continue.</span>
        <button type="button" onClick={onCheckAccess}>
          Check access
        </button>
        <button
          type="button"
          disabled={saving || retry}
          onClick={() => {
            if (window.confirm('Close this editor and discard any unsaved changes?')) onClose();
          }}
        >
          Close
        </button>
      </div>
    );
  const activeOperation = pending.current?.op;
  const archiveBusy = saving && ['archive', 'restore'].includes(activeOperation) && !retry;
  const transferBusy = saving && activeOperation === 'capture_transfer' && !retry;
  const saveBusy = saving && !archiveBusy && !transferBusy;
  const projectEditor = kind === 'Project';
  const TitleField = isMoney || kind === 'Task' ? 'textarea' : 'input';
  const nameField = (
    <label className="field-label composer-title project-name-field">
      <span className="sr-only">Title</span>
      <TitleField
        aria-label="Title"
        {...(TitleField === 'textarea' && { rows: 1, enterKeyHint: 'done' })}
        value={title}
        onChange={(event) =>
          updateTitle(isMoney ? event.target.value.replace(/[\r\n]+/g, ' ') : event.target.value)
        }
        placeholder={
          {
            Task: 'Give this task a clear name',
            JournalEntry: 'Note title',
            Area: 'Area name',
            Goal: 'Goal name',
            Event: 'Event title',
            Collection: 'Collection name',
            WorkspacePage: 'Page title',
            Expense: 'What did you spend on?',
            Income: 'Income source',
            FinancePlan: monthly ? 'Payment name' : 'Person or organization',
            Routine: initial.habit ? 'Habit name' : 'Routine name',
          }[kind] || 'Title'
        }
        onKeyDown={(event) => {
          if (
            kind !== 'WorkspacePage' &&
            !event.nativeEvent?.isComposing &&
            event.key === 'Enter' &&
            !event.shiftKey
          ) {
            event.preventDefault();
            save();
          }
        }}
      />
    </label>
  );
  const dismiss = () => {
    if (!inFlight.current && !pending.current) onClose();
  };
  return (
    <div
      className="modal-backdrop"
      onClick={() => !inFlight.current && !pending.current && onClose()}
    >
      <div
        ref={modal}
        className={
          'editor-modal record-composer' +
          (kind === 'WorkspacePage' ? ' page-editor-modal' : '') +
          (projectEditor ? ' project-editor-modal' : '')
        }
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={
          (readOnly ? 'View ' : record?.archived_at ? 'Restore ' : record ? 'Edit ' : 'Create ') +
          (kind === 'WorkspacePage' ? 'page' : editorLabel.toLowerCase())
        }
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            (event.metaKey || event.ctrlKey) &&
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            !readOnly &&
            !record?.archived_at &&
            !saving &&
            !pending.current
          ) {
            event.preventDefault();
            save();
          }
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <SheetGrabber panel={modal} disabled={saving || retry} onDismiss={dismiss} />
        <button
          className="modal-close"
          aria-label="Close"
          disabled={saving || retry}
          onClick={() => !inFlight.current && !pending.current && onClose()}
        >
          ×
        </button>
        <h2>
          {projectEditor
            ? record?.archived_at
              ? 'Restore project'
              : record
                ? 'Edit project'
                : 'Add project'
            : editorLabel}
        </h2>
        {record?.archived_at && (
          <p className="planning-caption">
            Restore {record.title}. Its original links are preserved.
            {kind === 'CollectionRecord' && ' Restore its parent first.'}
          </p>
        )}
        {readOnly && (
          <p className="planning-caption">
            This record reports integration or automation state. It cannot be changed here.
          </p>
        )}
        {projectEditor && !record?.archived_at && (
          <div className="project-editor-scroll">
            <ProjectEditor
              title={title}
              onTitleChange={updateTitle}
              data={data}
              onDataChange={(patch) => setData((current) => ({ ...current, ...patch }))}
              areaId={areaId}
              onAreaChange={setAreaId}
              projectId={projectId}
              onParentChange={setProjectId}
              projectOptions={projectOptions}
              catalog={catalog}
              definition={definition}
              disabled={saving || retry || readOnly}
              onSave={save}
            />
            {schema?.attachments && record && (
              <Attachments key={record.id} record={record} writesDisabled={saving || retry} />
            )}
          </div>
        )}
        {!projectEditor && (!record?.archived_at || readOnly) && (
          <div className="record-composer-scroll">
            <fieldset className="record-editor-fields" disabled={saving || retry || readOnly}>
              {balance ? (
                <BalanceFields data={data} setField={setField} onSave={save} />
              ) : supportsAppearance(kind) && definition.icon && definition.color ? (
                <AppearancePicker
                  kind={kind}
                  data={data}
                  onChange={(appearance) => setData((current) => ({ ...current, ...appearance }))}
                  nameField={nameField}
                />
              ) : (
                nameField
              )}
              {kind === 'Task' && intentOpen && (
                <div className="intent-suggestions" role="listbox">
                  <span>Statuses</span>
                  {[
                    ...new Set([
                      'todo',
                      'doing',
                      'done',
                      'blocked',
                      'waiting',
                      ...taskRecords.map((item) => item.data?.status).filter(Boolean),
                    ]),
                  ].map((token) => (
                    <button
                      type="button"
                      key={'status-' + token}
                      onClick={() => addIntentToken(token, true)}
                    >
                      {token}
                    </button>
                  ))}
                  <span>Labels</span>
                  {[
                    ...new Set([
                      'work',
                      'study',
                      'personal',
                      ...taskRecords.flatMap((item) =>
                        String(item.data?.labels || '')
                          .split(',')
                          .map((label) => label.trim())
                          .filter(Boolean),
                      ),
                    ]),
                  ].map((token) => (
                    <button
                      type="button"
                      key={'label-' + token}
                      onClick={() => addIntentToken(token, false)}
                    >
                      #{token}
                    </button>
                  ))}
                </div>
              )}
              {isMoney && (
                <MoneyFields
                  phrase={phrase}
                  setPhrase={setPhrase}
                  issue={finance.issue}
                  definition={definition}
                  initial={initial}
                  data={data}
                  setField={setField}
                  editing={Boolean(record)}
                />
              )}
              <div className="scope-fields">
                {hasArea && (!isMoney || detailsOpen || initialArea) && (
                  <ScopeSelect
                    label="Area"
                    empty={kind === 'Goal' ? 'Choose an area' : 'No area'}
                    required={kind === 'Goal'}
                    unavailable="Current area"
                    value={areaId}
                    onChange={setAreaId}
                    options={(catalog?.Area || []).filter(
                      (area) =>
                        kind !== 'Goal' || (!area.archived_at && !listForRoute('area:' + area.id)),
                    )}
                  />
                )}
                {hasProject && (!isMoney || detailsOpen || initialProject) && (
                  <ScopeSelect
                    label="Project"
                    empty="No project"
                    unavailable="Current project (unavailable)"
                    value={projectId}
                    onChange={setProjectId}
                    options={projectOptions}
                  />
                )}
              </div>
              {kind === 'Collection' && (
                <CollectionFieldsEditor
                  value={fieldsText}
                  onChange={setFieldsText}
                  original={record?.data?.fields || []}
                  types={schema?.custom_types || []}
                  kinds={layoutKinds}
                />
              )}
              {kind === 'WorkspacePage' && (
                <LayoutEditor
                  value={layoutText}
                  onChange={setLayoutText}
                  kinds={layoutKinds}
                  schema={schema}
                  recordId={record?.id}
                  catalog={catalog}
                  disabled={saving || retry}
                />
              )}
              {isMoney && (
                <button
                  type="button"
                  className="editor-details-toggle"
                  aria-expanded={detailsOpen}
                  onClick={() => setDetailsOpen(!detailsOpen)}
                >
                  <FolderKanban size={16} aria-hidden="true" /> Project and area
                </button>
              )}
              {!balance && detailsOpen && detailFields.length > 0 && (
                <div className="editor-fields">
                  {detailFields.map(([key, definition]) =>
                    kind === 'Routine' && key === 'habit' ? (
                      <HabitFields
                        key={key}
                        habit={data.habit}
                        onChange={(value) => setField(key, value)}
                      />
                    ) : kind === 'Area' && key === 'area_view' ? (
                      <ChoiceParameter key={key} icon={ListChecks} label="Area view">
                        <select
                          aria-label="Area view"
                          value={data.area_view || ''}
                          onChange={(event) => setField(key, event.target.value || null)}
                        >
                          <option value="">Automatic (based on linked records)</option>
                          <option value="tasks">Tasks</option>
                          <option value="study">Study</option>
                          <option value="finance">Finance</option>
                        </select>
                      </ChoiceParameter>
                    ) : kind === 'Area' && key === 'workspace_page_id' ? (
                      <ChoiceParameter key={key} icon={ListChecks} label="Overview layout">
                        <select
                          aria-label="Overview layout"
                          value={data[key] || ''}
                          onChange={(event) => setField(key, event.target.value || null)}
                        >
                          <option value={record.data[key]}>Keep linked layout</option>
                          <option value="">Unlink layout</option>
                        </select>
                      </ChoiceParameter>
                    ) : kind === 'Area' && key === 'subject_collection_id' ? (
                      <ChoiceParameter key={key} icon={ListChecks} label="Subject list">
                        <select
                          aria-label="Subject list"
                          value={data[key] || ''}
                          onChange={(event) => setField(key, event.target.value || null)}
                        >
                          <option value="">Automatic</option>
                          {data[key] &&
                            !(catalog?.Collection || []).some(
                              (item) =>
                                item.id === data[key] &&
                                !item.archived_at &&
                                item.area_id === record?.id,
                            ) && <option value={data[key]}>Current list (unavailable)</option>}
                          {(catalog?.Collection || [])
                            .filter((item) => !item.archived_at && item.area_id === record?.id)
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.title}
                              </option>
                            ))}
                        </select>
                      </ChoiceParameter>
                    ) : (
                      <Field
                        key={key}
                        name={key}
                        definition={definition}
                        custom={
                          kind === 'CollectionRecord' ||
                          (kind === 'JournalEntry' && key === 'task_id')
                        }
                        value={data[key]}
                        onChange={(value) => setField(key, value)}
                      />
                    ),
                  )}
                </div>
              )}
            </fieldset>
            {schema?.attachments &&
              record &&
              !record.archived_at &&
              ['JournalEntry', 'Area'].includes(kind) && (
                <Attachments key={record.id} record={record} writesDisabled={saving || retry} />
              )}
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <div>
            {record && !readOnly && (
              <button
                className="danger-button"
                disabled={saving || retry}
                aria-busy={archiveBusy || undefined}
                onClick={archive}
              >
                <BusyContent busy={archiveBusy}>
                  {record.archived_at ? 'Restore' : 'Archive'}
                </BusyContent>
              </button>
            )}
          </div>
          <div className="modal-actions">
            {kind === 'Capture' &&
              record &&
              !record.archived_at &&
              record.data.status !== 'processed' && (
                <button
                  className="cancel"
                  disabled={saving || retry}
                  aria-busy={transferBusy || undefined}
                  onClick={transfer}
                >
                  <BusyContent busy={transferBusy}>Move to tasks</BusyContent>
                </button>
              )}
            <button
              className="cancel"
              disabled={saving || retry}
              onClick={() => !inFlight.current && !pending.current && onClose()}
            >
              {readOnly ? 'Close' : 'Cancel'}
            </button>
            {!readOnly && (!record?.archived_at || retry) && (
              <button
                ref={saveButton}
                className="add"
                disabled={saving || (projectEditor && !retry && !title.trim())}
                aria-busy={saveBusy || undefined}
                onClick={save}
              >
                <BusyContent busy={saveBusy}>
                  {retry ? 'Retry request' : record ? 'Save changes' : 'Create'}
                </BusyContent>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
