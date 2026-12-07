import React from 'react';
import { TaskListView } from './TaskListView.jsx';
import { RecordTableView } from './RecordTableView.jsx';

export function DataView(props) {
  return props.kind === 'Task' ? <TaskListView {...props} /> : <RecordTableView {...props} />;
}
