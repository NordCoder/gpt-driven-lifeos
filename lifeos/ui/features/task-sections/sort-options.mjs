// Shared vocabulary; the same values drive the native list selector and Inbox menu.
export const TASK_SORT_OPTIONS = [
  { value: 'manual', label: 'Manual order' },
  { value: 'title', label: 'Title' },
  { value: 'priority', label: 'Priority' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'scheduled', label: 'Scheduled' },
];

export const taskSortLabel = (value) =>
  TASK_SORT_OPTIONS.find((option) => option.value === value)?.label || TASK_SORT_OPTIONS[0].label;
