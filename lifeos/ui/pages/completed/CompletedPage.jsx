import React from 'react';
import { EmptyState } from '../../shared/ui/EmptyState.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { HistoryList } from '../../shared/ui/HistoryList.jsx';
import { isTaskDone } from '../../entities/task/status.mjs';
import { matchesRecord } from '../../entities/task/query.mjs';

export function CompletedPage({ tasks, onOpen, onComplete, partial, query }) {
  const completed = tasks.filter(
    (task) => !task.archived_at && isTaskDone(task) && matchesRecord(task, query),
  );
  return (
    <section aria-label="Completed tasks">
      {completed.length ? (
        <HistoryList
          records={completed}
          timestampOf={(task) => task.data.completed_at}
          groupClassName="completed-group"
        >
          {(task) => (
            <TaskRow key={task.id} record={task} onOpen={onOpen} onComplete={onComplete} />
          )}
        </HistoryList>
      ) : (
        <EmptyState
          title={query ? 'No matching completed tasks' : 'No completed tasks yet'}
          detail={
            partial
              ? 'Only loaded records were searched. More tasks may exist.'
              : query
                ? 'Try another title or label.'
                : 'Tasks appear here when you check them off.'
          }
        />
      )}
    </section>
  );
}
