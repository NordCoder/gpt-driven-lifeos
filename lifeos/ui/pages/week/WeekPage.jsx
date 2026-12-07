import React, { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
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
import { WeekDay } from './WeekDay.jsx';
import { filterUnscheduled, groupWeekTasks, projectWeekTasks, UNSCHEDULED } from './week-model.mjs';

const collision = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

function Unscheduled({ tasks, projects, project, setProject, taskProps, dragging }) {
  const { setNodeRef, isOver } = useDroppable({ id: UNSCHEDULED });
  const visible = filterUnscheduled(tasks, project);
  return (
    <aside
      ref={setNodeRef}
      className={'week-unscheduled' + (isOver ? ' is-over' : '')}
      aria-label="Unscheduled tasks"
    >
      <h3>
        Unscheduled <small>{visible.length}</small>
      </h3>
      <select
        aria-label="Unscheduled project"
        value={project}
        onChange={(event) => setProject(event.target.value)}
      >
        <option value="">All projects</option>
        <option value="inbox">Inbox</option>
        {projects.map((record) => (
          <option key={record.id} value={record.id}>
            {record.title}
          </option>
        ))}
      </select>
      <div className="week-unscheduled-list">
        {visible.map((task) => (
          <WeekTask key={task.id} record={task} {...taskProps(task)} />
        ))}
        {!visible.length && <p className="planning-empty">No unscheduled tasks.</p>}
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
  onAdd,
  onOpen,
  onComplete,
  onMoveDate,
  onRetryMove,
  moves,
  pending,
  partial,
}) {
  const [offset, setOffset] = useState(0);
  const [showBacklog, setShowBacklog] = useState(true);
  const [showOther, setShowOther] = useState(false);
  const [project, setProject] = useState('');
  const [dragging, setDragging] = useState(null);
  const [choosing, setChoosing] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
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
  const projected = projectWeekTasks(tasks, moves);
  const { grouped, unscheduled, otherDates } = groupWeekTasks(projected, keys);
  const projectNames = new Map(projects.map((record) => [record.id, record.title]));
  const projectName = (task) =>
    task.project_id ? projectNames.get(task.project_id) || 'Project' : 'Inbox';
  const move = (id, destination) => {
    const record = tasks.find((task) => task.id === id);
    if (!record || moves?.has(id) || pending?.has?.(id)) return;
    if (taskDate(record) !== destination) onMoveDate?.(record, destination);
  };
  const taskProps = (task) => ({
    pending,
    move: moves?.get(task.id),
    projectName: projectName(task),
    showSchedule: otherDates.some((record) => record.id === task.id),
    onOpen,
    onComplete,
    onRetry: onRetryMove,
    onChooseDay: (record) => setChoosing(record.id),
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
          <span className="planning-caption">
            {tasks.length - unscheduled.length - otherDates.length} tasks this week ·{' '}
            {unscheduled.length} unscheduled
          </span>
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
      {partial && <p className="warning">Only the first 250 tasks are shown.</p>}
      <nav className="week-day-jump" aria-label="Jump to day">
        {dates.map((date) => (
          <button
            key={date.key}
            type="button"
            aria-label={'Jump to ' + date.key}
            aria-current={date.key === today ? 'date' : undefined}
            onClick={() =>
              document.getElementById('week-day-' + date.key)?.scrollIntoView({ block: 'start' })
            }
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
        <div className={'week-layout' + (showBacklog ? ' has-unscheduled' : '')}>
          <div className="week-view-grid">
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
          {showBacklog && (
            <Unscheduled
              tasks={unscheduled}
              projects={projects}
              project={project}
              setProject={setProject}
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
              <ChevronDown size={16} aria-hidden="true" /> Other dates{' '}
              <small>{otherDates.length}</small>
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
                projectName={projectName(dragged)}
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
