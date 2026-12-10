import React, { useMemo, useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { PanelRight, ChevronDown } from 'lucide-react';
import { DateNavigation } from '../../shared/ui/DateNavigation.jsx';
import { weekRangeLabel, dayLabel } from '../../shared/lib/planning-dates.mjs';
import { calendarBounds } from '../../config.mjs';
import { moveDate, taskDate } from './week-dates.mjs';
import { WeekTask, WeekTaskCard } from './WeekTask.jsx';
import { taskDestination } from '../../entities/task/presentation.mjs';
import { useTaskSourceCatalog } from '../../entities/task/useTaskSourceCatalog.mjs';
import { WeekDay } from './WeekDay.jsx';
import {
  filterUnscheduled,
  groupUnscheduled,
  groupWeekTasks,
  projectWeekTasks,
  selectedUnscheduled,
  UNSCHEDULED,
} from './week-model.mjs';

const collision = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

function Unscheduled({
  tasks,
  projects,
  project,
  setProject,
  taskProps,
  dragging,
  dates,
  selected,
  setSelected,
  onBatchMove,
  batchBusy,
  batchResult,
  moves,
  pending,
}) {
  const { setNodeRef, isOver } = useDroppable({ id: UNSCHEDULED });
  const [query, setQuery] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [destination, setDestination] = useState('');
  const visible = filterUnscheduled(tasks, project, query);
  const groups = grouped
    ? groupUnscheduled(visible, projects)
    : [{ key: 'all', title: '', tasks: visible }];
  const eligible = visible.filter((task) => !moves?.has(task.id) && !pending?.has?.(task.id));
  const checked = selectedUnscheduled(visible, selected, moves, pending);
  const toggle = (id) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = eligible.length > 0 && checked.length === eligible.length;
  return (
    <aside
      ref={setNodeRef}
      className={'week-unscheduled' + (isOver ? ' is-over' : '')}
      aria-label="Unscheduled tasks"
    >
      <div className="week-pool-heading">
        <h3>Unscheduled</h3>
        <button
          type="button"
          className="ghost-button"
          aria-pressed={grouped}
          onClick={() => setGrouped((value) => !value)}
        >
          Group by project
        </button>
      </div>
      <input
        className="week-pool-search"
        type="search"
        aria-label="Search unscheduled tasks"
        placeholder="Search tasks…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(new Set());
        }}
      />
      <select
        aria-label="Unscheduled project"
        value={project}
        onChange={(event) => {
          setProject(event.target.value);
          setSelected(new Set());
        }}
      >
        <option value="">All projects</option>
        <option value="inbox">Inbox</option>
        {projects.map((record) => (
          <option key={record.id} value={record.id}>
            {record.title}
          </option>
        ))}
      </select>
      {eligible.length > 0 && (
        <label className="week-pool-select">
          <input
            type="checkbox"
            checked={allSelected}
            disabled={batchBusy}
            onChange={() =>
              setSelected(new Set(allSelected ? [] : eligible.map((task) => task.id)))
            }
          />
          Select visible
        </label>
      )}
      {(checked.length > 0 || batchBusy) && (
        <div className="week-batch-actions">
          <span>{!batchBusy && checked.length + ' selected'}</span>
          <select
            aria-label="Schedule selected tasks"
            value={destination}
            disabled={batchBusy}
            onChange={(event) => setDestination(event.target.value)}
          >
            <option value="">Choose day</option>
            {dates.map((date) => (
              <option key={date.key} value={date.key}>
                {dayLabel(date.key)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="add"
            disabled={
              batchBusy || !checked.length || !dates.some((date) => date.key === destination)
            }
            aria-busy={batchBusy || undefined}
            onClick={() => void onBatchMove(checked, destination)}
          >
            <BusyContent busy={batchBusy}>Schedule selected</BusyContent>
          </button>
        </div>
      )}
      {batchResult && (
        <div className="week-batch-result" role="status">
          {batchResult.saved} scheduled · {batchResult.rejected} rejected · {batchResult.unknown}{' '}
          unconfirmed
          {batchResult.skipped > 0 && ' · ' + batchResult.skipped + ' skipped'}
          {batchResult.unknown > 0 && <p>Retry unconfirmed moves from their task cards.</p>}
        </div>
      )}
      <div className="week-unscheduled-list">
        {groups.map((group) => (
          <section className="week-pool-group" key={group.key}>
            {group.title && <h4>{group.title}</h4>}
            {group.tasks.map((task) => (
              <div className="week-pool-row" key={task.id}>
                <input
                  type="checkbox"
                  aria-label={'Select ' + task.title}
                  checked={selected.has(task.id)}
                  disabled={batchBusy || moves?.has(task.id) || pending?.has?.(task.id)}
                  onChange={() => toggle(task.id)}
                />
                <WeekTask record={task} {...taskProps(task)} />
              </div>
            ))}
          </section>
        ))}
        {!visible.length && (
          <p className="planning-empty">
            {tasks.length ? 'No matching tasks.' : 'No unscheduled tasks.'}
          </p>
        )}
        {isOver && dragging && !tasks.some((task) => task.id === dragging.id) && (
          <div
            className="week-drop-placeholder"
            style={{ minHeight: dragging.height }}
            aria-hidden="true"
          />
        )}
      </div>
    </aside>
  );
}

function WeekPage({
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
  const [offset, setOffset] = useState(0);
  const [showBacklog, setShowBacklog] = useState(true);
  const [showOther, setShowOther] = useState(false);
  const [project, setProject] = useState('');
  const [poolWidth, setPoolWidth] = useState(280);
  const [selected, setSelected] = useState(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResult, setBatchResult] = useState(null);
  const [dayMode, setDayMode] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [choosing, setChoosing] = useState(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const today = calendarBounds().today;
  const dates = useMemo(() => {
    const first = moveDate(calendarBounds().weekStart, offset * 7);
    return Array.from({ length: 7 }, (_, index) => {
      const key = moveDate(first, index);
      return { key, date: new Date(key + 'T12:00:00'), today };
    });
  }, [offset, today]);
  const keys = dates.map((date) => date.key);
  const focusDay = keys.includes(selectedDay)
    ? selectedDay
    : keys.includes(today)
      ? today
      : keys[0];
  const projected = projectWeekTasks(tasks, moves);
  const { grouped, unscheduled, otherDates } = groupWeekTasks(projected, keys);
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
  const taskProps = (task) => ({
    pending,
    move: moves?.get(task.id),
    destination: destination(task),
    showSchedule: otherDates.some((record) => record.id === task.id),
    onOpen,
    onComplete,
    onRetry: onRetryMove,
    onChooseDay: (record) => setChoosing(record.id),
    nativeActions: [
      {
        label: 'Move to',
        children: [
          ...dates.map((date) => ({
            label: dayLabel(date.key),
            selected: taskDate(task) === date.key,
            onSelect: () => move(task.id, date.key),
          })),
          {
            label: 'Unscheduled',
            selected: !taskDate(task),
            onSelect: () => move(task.id, null),
          },
        ],
      },
      ...(onArchive ? [{ label: 'Archive task', onSelect: () => onArchive(task) }] : []),
    ],
  });
  const chosen = tasks.find((task) => task.id === choosing);
  const dragged = projected.find((task) => task.id === dragging?.id);
  return (
    <section className="week-view" aria-label="Weekly task planner">
      <header className="week-view-heading planning-toolbar">
        <div>
          <p className="planning-title" aria-live="polite">
            {weekRangeLabel(dates[0].date, dates[6].date)}
          </p>
        </div>
        <div className="week-toolbar-actions">
          <DateNavigation
            unit="week"
            currentLabel="This week"
            onPrevious={() => setOffset((value) => value - 1)}
            onCurrent={() => setOffset(0)}
            onNext={() => setOffset((value) => value + 1)}
          />
          <button
            type="button"
            className="ghost-button"
            aria-expanded={showBacklog}
            onClick={() => setShowBacklog((value) => !value)}
          >
            <PanelRight size={17} aria-hidden="true" /> Unscheduled
          </button>
        </div>
      </header>
      {partial && (
        <p className="warning">
          Only the first 250 tasks are shown. Counts and empty days may be incomplete.
        </p>
      )}
      <div className="week-mobile-modes" role="group" aria-label="Week layout">
        <button
          type="button"
          className="ghost-button"
          aria-pressed={!dayMode}
          onClick={() => setDayMode(false)}
        >
          Week
        </button>
        <button
          type="button"
          className="ghost-button"
          aria-pressed={dayMode}
          onClick={() => setDayMode(true)}
        >
          Day
        </button>
      </div>
      <nav className="week-day-jump" aria-label="Jump to day">
        {dates.map((date) => (
          <button
            key={date.key}
            type="button"
            aria-label={'Jump to ' + date.key}
            aria-current={date.key === today ? 'date' : undefined}
            aria-pressed={dayMode ? date.key === focusDay : undefined}
            onClick={() => {
              setSelectedDay(date.key);
              if (!dayMode) {
                document.getElementById('week-day-' + date.key)?.scrollIntoView({ block: 'start' });
              }
            }}
          >
            <small>{date.date.toLocaleDateString('en-US', { weekday: 'short' })}</small>
            <b>{date.date.getDate()}</b>
            <span>{grouped.get(date.key).length || '—'}</span>
          </button>
        ))}
      </nav>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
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
        {showBacklog && (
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
          className={'week-layout' + (showBacklog ? ' has-unscheduled' : '')}
          style={{ '--pool-width': poolWidth + 'px' }}
        >
          <div className={'week-view-grid' + (dayMode ? ' is-day-mode' : '')}>
            {dates.map((date) => (
              <WeekDay
                key={date.key}
                date={date}
                focused={date.key === focusDay}
                tasks={grouped.get(date.key)}
                onAdd={onAdd}
                taskProps={taskProps}
                dragging={dragging}
              />
            ))}
          </div>
          {showBacklog && (
            <Unscheduled
              tasks={unscheduled}
              projects={projects}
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
              taskProps={taskProps}
              dragging={dragging}
            />
          )}
        </div>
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
              className="week-view-task week-drag-overlay"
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
