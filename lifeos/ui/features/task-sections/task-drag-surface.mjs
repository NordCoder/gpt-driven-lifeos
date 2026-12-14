// Only the row's own title, or Week's passive metadata, may activate drag.
export function isTaskDragSurface(target, boundary, id, week = false) {
  if (!target?.closest || !boundary?.contains(target)) return false;
  const row = target.closest(week ? '.week-view-task' : '.task-row');
  if (row?.dataset.taskId !== id) return false;
  if (target.closest(week ? '.week-view-title' : '.task-row-title')) return true;
  return Boolean(
    week && target.closest('.week-view-task-meta') && !target.closest('button, a, input, select'),
  );
}

export function touchTaskDragProps(drag, id, { disabled = false, week = false } = {}) {
  if (disabled) return {};
  const accepts = (event) => isTaskDragSurface(event.target, event.currentTarget, id, week);
  const start = drag.listeners?.onPointerDown ? 'onPointerDown' : 'onTouchStart';
  return {
    [start]: (event) => {
      if (event.pointerType && event.pointerType !== 'touch') return;
      if (accepts(event)) drag.listeners?.[start]?.(event);
    },
    onContextMenu: (event) => {
      if (accepts(event)) event.preventDefault();
    },
  };
}
