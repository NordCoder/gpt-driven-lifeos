import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SearchField } from '../../shared/ui/SearchField.jsx';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { dayLabel } from '../../shared/lib/planning-dates.mjs';
import { WeekTask } from './WeekTask.jsx';
import {
  filterUnscheduled,
  groupUnscheduled,
  selectedUnscheduled,
  UNSCHEDULED,
} from './week-model.mjs';

export function Unscheduled({
  tasks,
  projects,
  areas,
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
  mobile,
}) {
  const { setNodeRef, isOver } = useDroppable({ id: UNSCHEDULED, disabled: mobile });
  const [query, setQuery] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [destination, setDestination] = useState('');
  const visible = filterUnscheduled(tasks, project, query);
  const groups = grouped
    ? groupUnscheduled(visible, projects, areas)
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
      id="week-unscheduled-panel"
      className={
        'week-unscheduled' + (isOver ? ' is-over' : '') + (mobile ? ' is-mobile-pool' : '')
      }
      aria-label={mobile ? 'Task pool' : 'Unscheduled tasks'}
    >
      <div className="week-pool-heading">
        {!mobile && <h2>Unscheduled</h2>}
        <button
          type="button"
          className="ghost-button"
          aria-pressed={grouped}
          onClick={() => setGrouped((value) => !value)}
        >
          Group by project
        </button>
      </div>
      <div className="week-pool-search">
        <SearchField
          aria-label="Search unscheduled tasks"
          placeholder="Search tasks…"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setSelected(new Set());
          }}
        />
      </div>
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
        <option value="no-project">No project</option>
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
                <label className="week-pool-checkbox">
                  <input
                    type="checkbox"
                    aria-label={'Select ' + task.title}
                    checked={selected.has(task.id)}
                    disabled={batchBusy || moves?.has(task.id) || pending?.has?.(task.id)}
                    onChange={() => toggle(task.id)}
                  />
                </label>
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
      {(checked.length > 0 || batchBusy) && (
        <div className="week-batch-actions">
          <span aria-live="polite">{!batchBusy && checked.length + ' selected'}</span>
          <div className="week-batch-days" role="group" aria-label="Schedule selected tasks">
            {dates.map((date) => (
              <button
                key={date.key}
                type="button"
                data-schedule-day={date.key}
                aria-label={dayLabel(date.key)}
                aria-pressed={destination === date.key}
                disabled={batchBusy}
                onClick={() => setDestination(date.key)}
              >
                <small>
                  {date.date.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)}
                </small>
                <span>{date.date.getDate()}</span>
              </button>
            ))}
          </div>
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
    </aside>
  );
}
