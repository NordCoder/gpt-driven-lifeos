import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMobileSheet } from '../../shared/ui/useMobileSheet.mjs';
import { SheetGrabber } from '../../shared/ui/SheetGrabber.jsx';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
} from '@dnd-kit/core';
import { Inbox, ChevronDown, ChevronRight, X } from 'lucide-react';
import { useTaskDragSensors, usesTouchTaskDrag } from '../../features/task-sections/task-drag.mjs';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { taskDate } from './week-dates.mjs';
import { WeekTask, WeekTaskCard } from './WeekTask.jsx';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { createTaskActionSource } from '../../entities/task/context-actions.mjs';
import { scrollWeekDay } from './week-gestures.mjs';
import { useWeekSwipe } from './useWeekSwipe.mjs';
import { useTaskSourceCatalog } from '../../entities/task/useTaskSourceCatalog.mjs';
import { WeekDay, WeekDayPreview } from './WeekDay.jsx';
import { Unscheduled } from './Unscheduled.jsx';
import { groupWeekTasks, projectWeekTasks, UNSCHEDULED } from './week-model.mjs';

const collision = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

function WeekPage({
  weekNavigation,
  tasks = [],
  projects = [],
  catalog,
  catalogReady = true,
  sections = [],
  onAdd,
  onOpen,
  onComplete,
  onMoveDate,
  onArchive,
  onRetryMove,
  moves,
  pending,
  partial,
}) {
  const [desktopBacklog, setDesktopBacklog] = useState(true);
  const [mobileBacklog, setMobileBacklog] = useState(false);
  const poolPanel = useRef(null);
  const poolTrigger = useRef(null);
  const weekStrip = useRef(null);
  const weekRoot = useRef(null);
  const [poolActionSource] = useState(createTaskActionSource);
  const [poolActionId, setPoolActionId] = useState(null);
  const [showOther, setShowOther] = useState(false);
  const [project, setProject] = useState('');
  const [poolWidth, setPoolWidth] = useState(280);
  const [selected, setSelected] = useState(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [choosing, setChoosing] = useState(null);
  const closePool = () => {
    setMobileBacklog(false);
    setSelected(new Set());
  };
  const mobile = useMobileSheet(poolPanel, {
    enabled: mobileBacklog,
    onEscape: closePool,
    initialFocus: '[aria-label="Close unscheduled"]',
    returnFocus: poolTrigger,
  });
  const showBacklog = mobile ? mobileBacklog : desktopBacklog;
  useEffect(() => {
    if (!mobile) setMobileBacklog(false);
  }, [mobile]);
  // A small pan can already be visible before the first native touchmove.
  // Use pointer coordinates for both gestures so it cancels the long press too.
  const sensors = useTaskDragSensors(6, true, usesTouchTaskDrag() ? PointerSensor : undefined);
  const { dates, previousDates, nextDates, today } = weekNavigation;
  const keys = dates.map((date) => date.key);
  const projected = useMemo(() => projectWeekTasks(tasks, moves), [tasks, moves]);
  const { grouped, unscheduled, otherDates } = groupWeekTasks(projected, keys);
  // All three weeks are projections of the same confirmed bounded task list.
  // Never start additional network reads or freeze a second copy of records.
  const neighbors = useMemo(
    () =>
      [
        ['previous', previousDates],
        ['next', nextDates],
      ].map(([side, days]) => ({
        side,
        days,
        grouped: groupWeekTasks(
          projected,
          days.map((date) => date.key),
        ).grouped,
      })),
    [projected, previousDates, nextDates],
  );
  const sources = useTaskSourceCatalog(tasks, catalog, catalogReady);
  const sourceCatalog = { Project: projects, ...sources };
  const destination = (task) => taskDestination(task, sourceCatalog, sections);
  const move = (id, destination) => {
    const record = tasks.find((task) => task.id === id);
    if (!record || moves?.has(id) || pending?.has?.(id)) return 'skipped';
    if (taskDate(record) !== destination) return onMoveDate?.(record, destination);
    return 'skipped';
  };
  const batchMove = async (rows, destination) => {
    if (batchBusy || !keys.includes(destination)) return;
    setBatchBusy(true);
    setBatchResult(null);
    setSelected(new Set());
    const result = { saved: 0, rejected: 0, unknown: 0, skipped: 0 };
    try {
      // Each task is an independent revision-checked mutation. A partial failure
      // is not a transaction rollback; per-task move state remains retryable.
      for (const row of rows) {
        const outcome = await move(row.id, destination);
        result[Object.hasOwn(result, outcome) ? outcome : 'skipped']++;
      }
      setBatchResult(result);
    } finally {
      setBatchBusy(false);
    }
  };
  const scheduleActions = (task) => [
    {
      label: 'Schedule in week',
      children: [
        ...dates.map((date) => ({
          label: dayLabel(date.key),
          disabled: taskDate(task) === date.key,
          onSelect: () => move(task.id, date.key),
        })),
        {
          label: 'Unscheduled',
          disabled: !taskDate(task),
          onSelect: () => move(task.id, null),
        },
      ],
    },
  ];
  const taskProps = (task) => ({
    pending,
    move: moves?.get(task.id),
    destination: destination(task),
    showSchedule: otherDates.some((record) => record.id === task.id),
    onOpen,
    onComplete,
    onRetry: onRetryMove,
    onChooseDay: (record) => setChoosing(record.id),
    contextActions: scheduleActions(task),
  });
  // The mobile sheet is dismissed before the inspector opens. Its row source
  // would otherwise publish null on unmount. Validate against the live pool
  // and current revision for as long as the originating Week route exists.
  useLayoutEffect(() => {
    const record = unscheduled.find((task) => task.id === poolActionId);
    poolActionSource.publish(
      record && !moves?.has(record.id) && !pending?.has?.(record.id)
        ? { id: record.id, revision: record.revision, actions: scheduleActions(record) }
        : null,
    );
  });
  useLayoutEffect(() => () => poolActionSource.publish(null), [poolActionSource]);
  const firstDay = keys[0];
  const previousWeek = useRef(firstDay);
  useEffect(() => {
    if (previousWeek.current !== firstDay) {
      previousWeek.current = firstDay;
      weekStrip.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [firstDay]);
  const { previewing, handlers: swipeHandlers } = useWeekSwipe(weekRoot, {
    weekKey: firstDay,
    blocked: !mobile || Boolean(mobileBacklog || choosing),
    dragging: Boolean(dragging),
    onPrevious: weekNavigation.onPrevious,
    onNext: weekNavigation.onNext,
  });
  const dateCell = (date, tasks) => (
    <>
      <small>{date.date.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)}</small>
      <b>{date.date.getDate()}</b>
      <span
        className="week-day-jump-dot"
        data-has-tasks={tasks.length > 0 ? 'true' : 'false'}
        aria-hidden="true"
      />
    </>
  );

  const pool = showBacklog && (
    <Unscheduled
      tasks={unscheduled}
      projects={projects}
      areas={sources.Area}
      project={project}
      setProject={setProject}
      dates={dates}
      selected={selected}
      setSelected={setSelected}
      onBatchMove={batchMove}
      batchBusy={batchBusy}
      batchResult={batchResult}
      moves={moves}
      pending={pending}
      taskProps={(task) => ({
        ...taskProps(task),
        dragDisabled: mobile,
        onOpen: (kind, record, collection, field, source) => {
          if (mobile) {
            setPoolActionId(record.id);
            closePool();
          }
          onOpen?.(kind, record, collection, field, mobile ? poolActionSource : source);
        },
        onChooseDay: (record) => {
          if (mobile) closePool();
          setChoosing(record.id);
        },
      })}
      dragging={dragging}
      mobile={mobile}
    />
  );
  const chosen = tasks.find((task) => task.id === choosing);
  const dragged = projected.find((task) => task.id === dragging?.id);
  return (
    <section ref={weekRoot} className="week-view" aria-label="Weekly task planner">
      <div className="week-toolbar-actions">
        <button
          ref={poolTrigger}
          type="button"
          className="week-pool-trigger"
          aria-label="Unscheduled"
          aria-expanded={showBacklog}
          aria-haspopup={mobile ? 'dialog' : undefined}
          aria-controls={showBacklog ? 'week-unscheduled-panel' : undefined}
          onClick={() =>
            mobile ? setMobileBacklog((value) => !value) : setDesktopBacklog((value) => !value)
          }
        >
          <Inbox size={17} aria-hidden="true" />
          <span>Unscheduled</span>
          <small>{unscheduled.length}</small>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      {partial && (
        <p className="warning">
          Only the first 250 tasks are shown. Counts and empty days may be incomplete.
        </p>
      )}
      <nav
        ref={weekStrip}
        className="week-day-jump week-slide-viewport"
        aria-label="Jump to day"
        {...swipeHandlers}
      >
        <div className="week-strip-current week-slide-current">
          {dates.map((date) => (
            <button
              key={date.key}
              type="button"
              aria-label={'Jump to ' + date.key}
              aria-current={date.key === today ? 'date' : undefined}
              aria-description={grouped.get(date.key).length + ' tasks'}
              onClick={() => scrollWeekDay(date.key)}
            >
              {dateCell(date, grouped.get(date.key))}
            </button>
          ))}
        </div>
        {previewing &&
          neighbors.map(({ side, days, grouped: rows }) => (
            <div
              key={side}
              className={'week-strip-preview week-slide-preview is-' + side}
              aria-hidden="true"
              inert
            >
              {days.map((date) => (
                <div
                  key={date.key}
                  className="week-strip-preview-cell"
                  data-day={date.key}
                  data-today={date.key === today ? 'true' : undefined}
                >
                  {dateCell(date, rows.get(date.key))}
                </div>
              ))}
            </div>
          ))}
      </nav>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        autoScroll={{ threshold: { x: 0.1, y: 0.18 }, acceleration: 8 }}
        onDragStart={({ active }) =>
          setDragging({
            id: active.id,
            width: active.rect.current.initial?.width,
            height: active.rect.current.initial?.height,
          })
        }
        onDragCancel={() => setDragging(null)}
        onDragEnd={({ active, over }) => {
          setDragging(null);
          if (!over) return;
          const id = String(over.id);
          if (id === UNSCHEDULED || keys.includes(id))
            move(active.id, id === UNSCHEDULED ? null : id);
        }}
      >
        {showBacklog && !mobile && (
          <label className="week-pool-width">
            Panel width
            <input
              type="range"
              aria-label="Unscheduled panel width"
              min={220}
              max={360}
              step={20}
              value={poolWidth}
              onChange={(event) => setPoolWidth(Number(event.target.value))}
            />
          </label>
        )}
        <div
          className={'week-layout' + (showBacklog && !mobile ? ' has-unscheduled' : '')}
          style={{ '--pool-width': poolWidth + 'px' }}
        >
          <div className="week-slide-viewport week-agenda-viewport" {...swipeHandlers}>
            <div className="week-view-grid week-slide-current">
              {dates.map((date) => (
                <WeekDay
                  key={date.key}
                  date={date}
                  tasks={grouped.get(date.key)}
                  onAdd={onAdd}
                  taskProps={taskProps}
                  dragging={dragging}
                />
              ))}
            </div>
            {previewing &&
              neighbors.map(({ side, days, grouped: rows }) => (
                <div
                  key={side}
                  className={'week-preview-grid week-slide-preview is-' + side}
                  aria-hidden="true"
                  inert
                >
                  {days.map((date) => (
                    <WeekDayPreview
                      key={date.key}
                      date={date}
                      tasks={rows.get(date.key)}
                      destination={destination}
                      canAdd={Boolean(onAdd)}
                    />
                  ))}
                </div>
              ))}
          </div>
          {!mobile && pool}
        </div>
        {mobile &&
          mobileBacklog &&
          createPortal(
            <div className="modal-backdrop week-pool-backdrop" onClick={closePool}>
              <div
                ref={poolPanel}
                className="week-pool-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="Unscheduled tasks"
                tabIndex={-1}
                onClick={(event) => event.stopPropagation()}
              >
                <SheetGrabber panel={poolPanel} onDismiss={closePool} />
                <header className="week-pool-sheet-header">
                  <h2>
                    Unscheduled <small>{unscheduled.length}</small>
                  </h2>
                  <button
                    type="button"
                    className="ghost-button"
                    aria-label="Close unscheduled"
                    onClick={closePool}
                  >
                    <X size={20} aria-hidden="true" />
                  </button>
                </header>
                {pool}
              </div>
            </div>,
            document.body,
          )}
        {otherDates.length > 0 && (
          <section className="week-view-backlog" aria-label="Tasks outside this week">
            <button
              type="button"
              className="week-backlog-toggle"
              aria-expanded={showOther}
              onClick={() => setShowOther((value) => !value)}
            >
              <ChevronDown size={16} aria-hidden="true" /> Other dates
            </button>
            {showOther && (
              <div className="week-view-backlog-list">
                {otherDates.map((task) => (
                  <WeekTask key={task.id} record={task} {...taskProps(task)} />
                ))}
              </div>
            )}
          </section>
        )}
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <article
              className={
                'week-view-task week-drag-overlay' +
                (usesTouchTaskDrag() ? ' is-touch-week-task' : '')
              }
              aria-hidden="true"
              style={{ width: dragging.width }}
            >
              <WeekTaskCard
                record={dragged}
                destination={destination(dragged)}
                showSchedule={otherDates.some((record) => record.id === dragged.id)}
                overlay
              />
            </article>
          )}
        </DragOverlay>
      </DndContext>
      {chosen && (
        <div className="modal-backdrop" onClick={() => setChoosing(null)}>
          <div
            className="editor-modal week-move-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={'Move ' + chosen.title}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setChoosing(null);
            }}
          >
            <h2>Move task</h2>
            {onArchive && (
              <button
                type="button"
                className="ghost-button task-archive-action"
                onClick={() => {
                  if (onArchive(chosen)) setChoosing(null);
                }}
              >
                Archive task
              </button>
            )}
            <p>{chosen.title}</p>
            <div className="week-move-options">
              {dates.map((date) => (
                <button
                  key={date.key}
                  className="cancel"
                  type="button"
                  onClick={() => {
                    move(chosen.id, date.key);
                    setChoosing(null);
                  }}
                >
                  {dayLabel(date.key)}
                </button>
              ))}
              <button
                className="cancel"
                type="button"
                onClick={() => {
                  move(chosen.id, null);
                  setChoosing(null);
                }}
              >
                Unscheduled
              </button>
            </div>
            <button
              className="ghost-button"
              type="button"
              autoFocus
              onClick={() => setChoosing(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default WeekPage;
