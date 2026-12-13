import React from 'react';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { localDate as dateKey } from '../../config.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';

export function CompletedPage({ tasks, onOpen, onComplete, partial, query }) {
  const groups = new Map();
  for (const task of tasks.filter((task) => isTaskDone(task) && matchesRecord(task, query))) {
    const date = dateKey(task.data?.completed_at) || '';
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(task);
  }
  const days = [...groups.keys()].sort((a, b) => b.localeCompare(a));
  return (
    <section className="browse-list history-list">
      <div className="view-toolbar browse-group-heading">
        <div>
          <h2>Completed tasks</h2>
        </div>
      </div>
      {partial && <p className="warning">Only the first 250 tasks are shown.</p>}
      {days.length ? (
        days.map((day) => (
          <section className="completed-group" key={day || 'unknown'}>
            <h3>
              {day
                ? new Date(day + 'T12:00:00').toLocaleDateString(undefined, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })
                : 'Date unknown'}
            </h3>
            <div className="browse-card">
              {groups.get(day).map((task) => (
                <TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <Empty
          title={query ? 'No matching completed tasks' : 'No completed tasks yet'}
          detail={
            partial
              ? 'Only loaded records were searched. More tasks may exist.'
              : 'Finished tasks will appear here.'
          }
        />
      )}
    </section>
  );
}
