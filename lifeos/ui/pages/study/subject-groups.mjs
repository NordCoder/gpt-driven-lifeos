import { isTaskDone } from '../../entities/task/status.mjs';

export function groupSubjectRecords(tasks, notes) {
  const taskMap = new Map();
  const noteMap = new Map();

  function append(map, id, record) {
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(record);
  }

  for (const task of tasks) {
    const id = task.data?.subject_id;
    if (id && !isTaskDone(task) && task.data?.status !== 'cancelled') append(taskMap, id, task);
  }
  for (const note of notes) {
    const id = note.data?.subject_id;
    if (id) append(noteMap, id, note);
  }
  return { taskMap, noteMap };
}
