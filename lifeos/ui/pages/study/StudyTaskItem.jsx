import React from 'react';
import { TaskRow } from '../../entities/task/TaskRow.jsx';

export function TaskItem({ task, onOpen, onComplete, onAddSubtask }) {
  return (
    <div className="study-task">
      <TaskRow record={task} onOpen={onOpen} onComplete={onComplete} onAddSubtask={onAddSubtask} />
    </div>
  );
}
