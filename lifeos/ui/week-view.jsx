import React, {useMemo, useState} from 'react';
import {DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors} from '@dnd-kit/core';
import {ChevronLeft, ChevronRight, Circle, CircleCheck, Plus} from 'lucide-react';
import {calendarBounds, localDate} from './config.mjs';

const weekday = new Intl.DateTimeFormat('en-US', {weekday: 'short'});
const monthDay = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric'});
const dayKey = value => localDate(value);
const moveDate = (date, days) => {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return localDate(next.toISOString());
};
const scheduledAtNoon = date => new Date(`${date}T12:00:00`).toISOString();
const taskDate = task => dayKey(task.data?.scheduled_at) || dayKey(task.data?.due_date);
const isPending = (pending, record) => pending instanceof Set ? pending.has(record.id) : Boolean(pending?.[record.id]);

function WeekTask({record, onOpen, onComplete, onMoveDate, dates, pending}) {
  const busy = isPending(pending, record);
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({id: record.id, disabled: busy});
  const scheduledDay = taskDate(record);

  return <article ref={setNodeRef} className={`week-view-task${isDragging ? ' is-dragging' : ''}`}>
    <div className="week-view-task-main">
      <button
        type="button"
        className="week-view-drag"
        aria-label={`Drag ${record.title}; use the date menu to move by keyboard`}
        {...attributes}
        {...listeners}
      >
        <span aria-hidden="true">⠿</span>
      </button>
      <button type="button" className="week-view-complete" aria-label={`${record.data?.status === 'done' ? 'Reopen' : 'Complete'} ${record.title}`} disabled={!onComplete || busy} aria-busy={busy || undefined} onClick={() => onComplete?.(record)}>
        {record.data?.status === 'done' ? <CircleCheck size={17} aria-hidden="true"/> : <Circle size={17} aria-hidden="true"/>}
      </button>
      <button type="button" className="week-view-title" onClick={() => onOpen?.('Task', record)}>{record.title}</button>
    </div>
    <div className="week-view-task-meta">
      {record.data?.due_date && <time dateTime={record.data.due_date}>{monthDay.format(new Date(`${record.data.due_date}T12:00:00`))}</time>}
      <label className="week-view-move-label">
        <span className="week-view-sr-only">Move {record.title} to another day</span>
        <select aria-label={`Move ${record.title} to another day`} disabled={!onMoveDate || busy} value={dates.some(date => date.key === scheduledDay) ? scheduledDay : ''} onChange={event => event.target.value && onMoveDate?.(record, event.target.value)}>
          <option value="">Move to…</option>
          {dates.map(date => <option key={date.key} value={date.key}>{weekday.format(date.date)} {monthDay.format(date.date)}</option>)}
        </select>
      </label>
    </div>
  </article>;
}

function WeekDay({date, tasks, onAdd, pending}) {
  const key = date.key;
  const {setNodeRef, isOver} = useDroppable({id: key});
  return <section ref={setNodeRef} className={`week-view-day${key === date.today ? ' is-today' : ''}${isOver ? ' is-over' : ''}`} aria-label={`${weekday.format(date.date)} ${monthDay.format(date.date)}, ${tasks.length} tasks`}>
    <header className="week-view-day-head">
      <div className="week-view-day-label"><span>{weekday.format(date.date)}</span><b>{date.date.getDate()}</b></div>
      <span className="week-view-count" aria-label={`${tasks.length} tasks`}>{tasks.length}</span>
      {onAdd && <button type="button" className="week-view-add" aria-label={`Add task on ${key}`} onClick={() => onAdd('Task', {data: {scheduled_at: scheduledAtNoon(key)}})}><Plus size={16}/></button>}
    </header>
    <div className="week-view-day-tasks">
      {tasks.map(task => <WeekTask key={task.id} record={task} dates={date.weekDates} onOpen={date.onOpen} onComplete={date.onComplete} onMoveDate={date.onMoveDate} pending={pending}/ >)}
      {!tasks.length && onAdd && <button type="button" className="week-view-empty" onClick={() => onAdd('Task', {data: {scheduled_at: scheduledAtNoon(key)}})}>Add a task</button>}
    </div>
  </section>;
}

function WeekView({tasks = [], onAdd, onOpen, onComplete, onMoveDate, pending}) {
  const [offset, setOffset] = useState(0);
  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 6}}),
    useSensor(KeyboardSensor)
  );
  const today = calendarBounds().today;
  const dates = useMemo(() => {
    const first = moveDate(calendarBounds().weekStart, offset * 7);
    return Array.from({length: 7}, (_, index) => {
      const key = moveDate(first, index);
      return {key, date: new Date(`${key}T12:00:00`), today};
    });
  }, [offset, today]);
  const keys = dates.map(date => date.key);
  const grouped = new Map(keys.map(key => [key, []]));
  const backlog = [];
  for (const task of tasks) {
    const date = taskDate(task);
    if (grouped.has(date)) grouped.get(date).push(task);
    else backlog.push(task);
  }
  const weekLabel = `${monthDay.format(dates[0].date)} – ${new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', year: 'numeric'}).format(dates[6].date)}`;
  const dateRecords = dates.map(date => ({...date, weekDates: dates, onOpen, onComplete, onMoveDate}));
  const onDragEnd = ({active, over}) => {
    if (!over || !keys.includes(String(over.id))) return;
    const record = tasks.find(task => task.id === active.id);
    if (record && taskDate(record) !== over.id) onMoveDate?.(record, String(over.id));
  };
  return <section className="week-view" aria-label="Weekly task planner">
    <header className="week-view-heading">
      <div>
        <h2>Week</h2>
        <p>{weekLabel}</p>
      </div>
      <nav className="week-view-navigation" aria-label="Week navigation">
        <button type="button" aria-label="Previous week" title="Previous week" onClick={() => setOffset(value => value - 1)}><ChevronLeft size={18}/></button>
        <button type="button" className="week-view-today" onClick={() => setOffset(0)}>This week</button>
        <button type="button" aria-label="Next week" title="Next week" onClick={() => setOffset(value => value + 1)}><ChevronRight size={18}/></button>
      </nav>
    </header>
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="week-view-grid">
        {dateRecords.map(date => <WeekDay key={date.key} date={date} tasks={grouped.get(date.key)} onAdd={onAdd} pending={pending}/ >)}
      </div>
      {backlog.length > 0 && <section className="week-view-backlog" aria-label="Tasks outside this week">
        <h3>Other dates</h3>
        <div className="week-view-backlog-list">{backlog.map(task => <div key={task.id}>
          <WeekTask record={task} dates={dateRecords} onOpen={onOpen} onComplete={onComplete} onMoveDate={onMoveDate} pending={pending}/>
        </div>)}</div>
      </section>}
    </DndContext>
  </section>;
}

export default WeekView;
