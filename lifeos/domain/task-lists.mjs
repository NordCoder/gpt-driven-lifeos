// Fixed identities keep list membership independent of display names and locale.
// Each backing Area is materialized by its first explicit write.
export const taskLists = [
  { key: 'reminders', title: 'Reminders', id: 'los_87ed7b50ae444e47890084a3946ec174' },
  { key: 'shopping', title: 'Shopping list', id: 'los_58e05b16c0824031b17e12e0691b6ab8' },
];

/** @param {typeof taskLists[number]} list */
export const listRoute = (list) => 'area:' + list.id;
/** @param {string} route */
export const listForRoute = (route) => taskLists.find((list) => listRoute(list) === route);
/** @param {typeof taskLists[number]} list */
export const listAreaArgs = (list) => ({
  kind: 'Area',
  title: list.title,
  data: { area_view: 'tasks' },
  mutation_key: 'lifeos_list_' + list.key + '_v1',
});

export const reminders = taskLists.find((list) => list.key === 'reminders');
