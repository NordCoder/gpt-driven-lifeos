import React, { useContext, useId, useRef, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import {
  OrderRoot,
  SectionDrop,
  orderCollision,
} from '../../features/task-sections/TaskOrderControls.jsx';
import {
  canOrderRoot,
  canOrderSection,
  planTaskOrder,
  projectTaskOrder,
  sectionRoots,
} from '../../features/task-sections/order-model.mjs';
import { ChevronRight } from 'lucide-react';
import { InlineTaskAdd } from '../../features/task-editor/InlineTaskAdd.jsx';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { statusText } from '../../entities/record/presentation.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';
import { isOpenTask, isTaskCancelled } from '../../entities/task/status.mjs';
import { sortSections, nextSectionPosition } from '../../features/task-sections/section-order.mjs';
import { TASK_SORT_OPTIONS } from '../../features/task-sections/sort-options.mjs';
import { TaskTree } from './TaskTree.jsx';
import { SectionFormSurface } from '../../features/task-sections/SectionFormSurface.jsx';
import { groupTasksBySection, childTaskDefaults } from '../../entities/task/tree.mjs';
import { isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { PendingContext, SectionsContext } from '../../entities/task/contexts.mjs';

export function TaskListView({
  records,
  onOpen,
  onAdd,
  onComplete,
  query,
  inbox,
  hideStatusFilter = false,
  statusFilter,
  disableOrder = false,
  filteredView = false,
  includeCancelled = false,
  sortMode,
  onSortChange,
  hideSortControl = false,
}) {
  const [localFilter, setFilter] = useState('all'),
    [collapsed, setCollapsed] = useState({}),
    [folded, setFolded] = useState({}),
    [form, setForm] = useState(null),
    [sectionError, setSectionError] = useState(''),
    [saving, setSaving] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const filter = statusFilter ?? localFilter;
  const [localSort, setLocalSort] = useState('manual');
  const sort = sortMode ?? localSort;
  const setSort = onSortChange || setLocalSort;
  const sectionRequest = useRef(null);
  const sectionInvoker = useRef(null);
  const sectionTitleId = useId();
  const {
    sections: allSections,
    scope,
    change,
    lifecyclePending,
    batchPending,
    reorder,
    partial,
    ordering,
    orderProjection,
  } = useContext(SectionsContext);
  const pending = useContext(PendingContext);
  const [dragging, setDragging] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );
  const sections = sortSections(
    allSections.filter(
      (section) =>
        section.data.scope_type === scope.scope_type &&
        (section.data.scope_id || null) === (scope.scope_id || null),
    ),
  );
  const all = projectTaskOrder(records.Task || [], orderProjection || new Map()).filter(
    (record) =>
      isOpenTask(record) || (includeCancelled && !record.archived_at && isTaskCancelled(record)),
  );
  const statuses = [...new Set(all.map((record) => record.data?.status).filter(Boolean))];
  const filtered = all.filter(
    (record) =>
      matchesRecord(record, query) && (inbox || filter === 'all' || record.data?.status === filter),
  );
  const grouped = groupTasksBySection(filtered, sections);
  const orderAvailable = Boolean(
    reorder &&
      !partial &&
      !disableOrder &&
      !query &&
      filter === 'all' &&
      sort === 'manual' &&
      !inbox?.incomplete,
  );
  const orderEnabled =
    orderAvailable &&
    !ordering &&
    !batchPending &&
    !lifecyclePending?.size &&
    !all.some((record) => pending.has(record.id));
  const sectionBusy = saving || uncertain || batchPending || ordering || lifecyclePending?.size > 0;
  const canChangeOrder = orderEnabled && !sectionBusy;
  const destinationKeys = new Set(
    [...grouped.values()].filter(canOrderSection).map((section) => section.key),
  );
  const move = (id, destination, before = null) => {
    if (!orderEnabled) return;
    const plan = planTaskOrder(grouped, id, destination, before);
    if (plan?.length) reorder(plan);
  };
  const actionsFor = (row, section) => {
    if (!orderEnabled || !canOrderRoot(row, section)) return [];
    const roots = sectionRoots(section);
    const index = roots.findIndex((item) => item.id === row.id);
    return [
      ...(index > 0
        ? [
            {
              label: 'Move task up',
              onSelect: () => move(row.id, section.key, roots[index - 1].id),
            },
          ]
        : []),
      ...(index < roots.length - 1
        ? [
            {
              label: 'Move task down',
              onSelect: () => move(row.id, section.key, roots[index + 2]?.id || null),
            },
          ]
        : []),
      ...[...grouped.values()]
        .filter((target) => target.key !== section.key && destinationKeys.has(target.key))
        .map((target) => ({
          label:
            'Move to ' +
            (target.key === 'unsectioned'
              ? 'Unsectioned'
              : target.title +
                (sections.filter((item) => item.title === target.title).length > 1
                  ? ' · ' + target.key.slice(-8)
                  : '')),
          onSelect: () => move(row.id, target.key),
        })),
    ];
  };
  const openSectionForm = (next, invoker) => {
    if (sectionBusy || sectionRequest.current) return;
    sectionInvoker.current = invoker;
    setSectionError('');
    setForm(next);
  };
  const cancelSection = () => {
    if (saving || sectionRequest.current) return;
    setSectionError('');
    setForm(null);
    // The mobile sheet restores its invoker after releasing the background.
    // The nonmodal desktop form can return focus immediately.
    const invoker = sectionInvoker.current;
    if (invoker?.isConnected && !invoker.closest('[inert]')) invoker.focus({ preventScroll: true });
  };
  const saveSection = async (event) => {
    event.preventDefault();
    if (!form?.title.trim() || saving || sectionRequest.current?.saving) return;
    const operation = sectionRequest.current || {
      action: form.action || (form.record ? 'rename' : 'create'),
      options: {
        record: form.record,
        title: form.title.trim(),
        scope,
        position: nextSectionPosition(sections),
        mutation_key: mutationKey(),
      },
    };
    sectionRequest.current = { ...operation, saving: true };
    setSaving(true);
    setSectionError('');
    try {
      await change(operation.action, operation.options);
      sectionRequest.current = null;
      setUncertain(false);
      setForm(null);
    } catch (error) {
      const unknown = isUnknownOutcome(error);
      sectionRequest.current = unknown ? operation : null;
      setUncertain(unknown);
      setSectionError(
        unknown
          ? 'Result unknown. Retry sends the same request.'
          : error.code || error.message || 'Could not save section',
      );
    } finally {
      setSaving(false);
    }
  };
  const sectionForm = () => (
    <SectionFormSurface
      title={
        form.action === 'archive'
          ? 'Archive section'
          : form.record
            ? 'Rename section'
            : 'Create section'
      }
      blocked={saving || uncertain}
      onClose={cancelSection}
      returnFocus={sectionInvoker}
    >
      <form
        className="section-form"
        aria-label={
          form.action === 'archive'
            ? 'Archive section'
            : form.record
              ? 'Rename section'
              : 'Create section'
        }
        onSubmit={saveSection}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent?.isComposing) cancelSection();
          if (event.key === 'Enter' && event.nativeEvent?.isComposing) event.preventDefault();
        }}
      >
        {form.action === 'archive' ? (
          <p>
            Archive this section? Tasks stay accessible. Restore the section to recover its
            grouping.
          </p>
        ) : (
          <>
            <label className="sr-only" htmlFor={sectionTitleId}>
              Section name
            </label>
            <input
              id={sectionTitleId}
              autoFocus
              maxLength={100}
              value={form.title}
              disabled={saving || uncertain}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="Section name"
            />
          </>
        )}
        <button
          className="add"
          type="submit"
          aria-busy={saving || undefined}
          disabled={saving || !form.title.trim()}
        >
          <BusyContent busy={saving}>
            {uncertain ? 'Retry request' : form.action === 'archive' ? 'Archive section' : 'Save'}
          </BusyContent>
        </button>
        <button
          type="button"
          className="cancel"
          disabled={saving || uncertain}
          onClick={cancelSection}
        >
          Cancel
        </button>
        {sectionError && (
          <p className="form-error section-form-error" role="alert">
            {sectionError}
          </p>
        )}
      </form>
    </SectionFormSurface>
  );
  const addChild = (parent) => onAdd('Task', childTaskDefaults(parent));
  const showStatus = !inbox && !hideStatusFilter && (statuses.length > 0 || filter !== 'all');
  const showSort =
    !hideSortControl && (sortMode !== undefined || all.length > 1 || sort !== 'manual');
  return (
    <section className={'data-view task-list-view' + (inbox ? ' inbox-unified' : '')}>
      {(showStatus || showSort) && (
        <div className="view-toolbar task-list-filter">
          <div className="toolbar-actions">
            {showStatus && (
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                {filter !== 'all' && !statuses.includes(filter) && (
                  <option value={filter}>{statusText(filter)} (no loaded tasks)</option>
                )}
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {statusText(status)}
                  </option>
                ))}
              </select>
            )}
            {showSort && (
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                aria-label="Sort tasks"
                disabled={ordering || batchPending}
              >
                {TASK_SORT_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}
      {!filteredView && (query || filter !== 'all') && (
        <p className="planning-caption">
          A new task may not match the current view. Clear filters to find it.
        </p>
      )}
      {reorder && !orderAvailable && (
        <p className="planning-caption" role="status">
          {partial || inbox?.incomplete
            ? 'Ordering is unavailable with partial data.'
            : disableOrder
              ? 'Change order in the original task list, not this combined view.'
              : sort !== 'manual'
                ? 'Return to manual order to reorder tasks and sections.'
                : 'Clear filters to change task or section order.'}
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={orderCollision}
        onDragStart={({ active }) => setDragging(filtered.find((row) => row.id === active.id))}
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ active, over }) => {
          setDragging(null);
          if (over?.data.current)
            move(active.id, over.data.current.section, over.data.current.before);
        }}
      >
        <div className={'task-sections' + (inbox ? ' inbox-list' : '')}>
          {[...grouped.values()].map((section) => {
            const unsectioned = section.key === 'unsectioned';
            const isCollapsed = !unsectioned && Boolean(collapsed[section.key]);
            return (
              <SectionDrop
                section={section}
                key={section.key}
                enabled={orderEnabled && destinationKeys.has(section.key)}
              >
                {!unsectioned && (
                  <div className="section-header-row">
                    <button
                      className="section-head"
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsed((value) => ({ ...value, [section.key]: !value[section.key] }))
                      }
                    >
                      <span className={'section-chevron' + (isCollapsed ? ' collapsed' : '')}>
                        <ChevronRight size={17} />
                      </span>
                      <span className="section-title">
                        <b>{section.title}</b>
                      </span>
                    </button>
                    {section.key.startsWith('legacy:') && (
                      <div className="section-tools">
                        <button
                          disabled={!canChangeOrder}
                          onClick={() =>
                            void change('convert', {
                              title: section.title,
                              tasks: section.rows,
                              scope,
                              sections,
                            }).catch(() => {})
                          }
                        >
                          Save section
                        </button>
                      </div>
                    )}
                    {section.record && (
                      <ActionMenu
                        label={`Actions for section ${section.title}`}
                        disabled={batchPending || lifecyclePending?.has(section.record.id)}
                        actions={[
                          {
                            label: 'Rename section',
                            disabled: sectionBusy,
                            onSelect: (invoker) =>
                              openSectionForm(
                                { record: section.record, title: section.title },
                                invoker,
                              ),
                          },
                          {
                            label: 'Archive section',
                            disabled: sectionBusy,
                            onSelect: (invoker) =>
                              openSectionForm(
                                {
                                  action: 'archive',
                                  record: section.record,
                                  title: section.title,
                                },
                                invoker,
                              ),
                          },
                          {
                            label: 'Move up',
                            disabled: !canChangeOrder || sections.indexOf(section.record) === 0,
                            onSelect: () =>
                              void change('move', {
                                record: section.record,
                                direction: -1,
                                sections,
                              }).catch(() => {}),
                          },
                          {
                            label: 'Move down',
                            disabled:
                              !canChangeOrder ||
                              sections.indexOf(section.record) === sections.length - 1,
                            onSelect: () =>
                              void change('move', {
                                record: section.record,
                                direction: 1,
                                sections,
                              }).catch(() => {}),
                          },
                        ]}
                      />
                    )}
                  </div>
                )}
                {form?.record?.id === section.record?.id && form?.record && sectionForm()}
                <AnimatedDisclosure open={!isCollapsed}>
                  <div className="section-rows">
                    <TaskTree
                      rows={section.rows}
                      sort={sort}
                      folded={folded}
                      onToggle={(id) => setFolded((value) => ({ ...value, [id]: !value[id] }))}
                      onOpen={onOpen}
                      onComplete={onComplete}
                      onAddSubtask={addChild}
                      rootActions={(row) => actionsFor(row, section)}
                      wrapRoot={(row, node) =>
                        orderAvailable && canOrderRoot(row, section) ? (
                          <OrderRoot
                            key={row.id}
                            record={row}
                            section={section}
                            disabled={!orderEnabled || isCollapsed}
                          >
                            {node}
                          </OrderRoot>
                        ) : (
                          node
                        )
                      }
                    />
                  </div>
                  {unsectioned && inbox?.empty && (
                    <p className="planning-empty inbox-empty" role="status">
                      {inbox.empty === 'partial'
                        ? 'No matching items in the loaded records.'
                        : inbox.empty === 'filtered'
                          ? 'No matching items.'
                          : 'Your inbox is clear.'}
                    </p>
                  )}
                  {unsectioned && !inbox && !filtered.length && (
                    <p className="planning-empty" role="status">
                      {partial
                        ? 'No matching tasks in the loaded records. More may exist.'
                        : query || filteredView || filter !== 'all'
                          ? 'No matching tasks.'
                          : 'No tasks yet.'}
                    </p>
                  )}
                  {!isCollapsed && (
                    <InlineTaskAdd
                      slot={unsectioned ? 'list' : 'section:' + section.key}
                      label={unsectioned ? 'New task' : 'Add task'}
                      defaults={{
                        data: section.record
                          ? { section_id: section.record.id }
                          : section.key.startsWith('legacy:')
                            ? { section: section.title }
                            : {},
                      }}
                      onAdd={onAdd}
                    />
                  )}
                </AnimatedDisclosure>
              </SectionDrop>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && <div className="task-order-overlay">{dragging.title}</div>}
        </DragOverlay>
      </DndContext>
      <div className="task-list-additions">
        <button
          className="add-section-inline"
          disabled={sectionBusy}
          onClick={(event) => openSectionForm({ title: '' }, event.currentTarget)}
        >
          <span>Add section</span>
        </button>
      </div>
      {form && !form.record && sectionForm()}
    </section>
  );
}
