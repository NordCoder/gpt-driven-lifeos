import { mutationKey } from '../../shared/api/client.mjs';

const MAX_RANK = 1000000;
const rank = (section) => section.data?.position;
const valid = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_RANK;

export function sortSections(sections) {
  return [...sections].sort(
    (a, b) =>
      (valid(rank(a)) ? rank(a) : MAX_RANK + 1) -
        (valid(rank(b)) ? rank(b) : MAX_RANK + 1) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

export function nextSectionPosition(sections) {
  const ranks = sections.map(rank).filter(valid);
  return ranks.length ? Math.min(MAX_RANK, Math.max(...ranks) + 1024) : 0;
}

export function planSectionMove(sections, id, direction) {
  const original = sortSections(sections);
  const index = original.findIndex((section) => section.id === id);
  const destination = index + direction;
  if (
    index < 0 ||
    ![-1, 1].includes(direction) ||
    destination < 0 ||
    destination >= original.length
  )
    return [];
  const ordered = [...original];
  const [moved] = ordered.splice(index, 1);
  ordered.splice(destination, 0, moved);
  const remaining = ordered.filter((section) => section.id !== id);
  const strict = remaining.every(
    (section, i) => valid(rank(section)) && (!i || rank(remaining[i - 1]) < rank(section)),
  );
  const low = destination ? rank(ordered[destination - 1]) : -1;
  const high = destination + 1 < ordered.length ? rank(ordered[destination + 1]) : MAX_RANK + 1;
  const position =
    destination + 1 < ordered.length
      ? Math.floor((low + high) / 2)
      : Math.min(MAX_RANK, low + 1024);
  if (strict && valid(position) && low < position && position < high)
    return [{ record: moved, position }];
  const spacing = Math.max(1, Math.min(1024, Math.floor(MAX_RANK / ordered.length)));
  return ordered
    .map((record, i) => ({ record, position: (i + 1) * spacing }))
    .filter((entry) => rank(entry.record) !== entry.position);
}

export function sectionBatchPlan(action, options, constraints, makeKey = mutationKey) {
  if (constraints.sectionPartial || constraints.taskPartial || options.filtered)
    throw Error('Load all tasks and sections and clear filters before changing order.');
  if (action === 'move') {
    return {
      title: 'section order',
      steps: planSectionMove(options.sections, options.record.id, options.direction).map(
        ({ record, position }) => ({
          op: 'update',
          args: {
            id: record.id,
            expected_revision: record.revision,
            mutation_key: makeKey(),
            data: { position },
          },
        }),
      ),
    };
  }
  if (action !== 'convert') throw Error('Unsupported section operation');
  const matches = options.sections.filter((section) => section.title === options.title);
  if (matches.length > 1) throw Error('Multiple sections share this name. Rename one first.');
  const tasks = options.tasks.filter(
    (task) => task.data?.section === options.title && !task.data?.section_id,
  );
  if (!tasks.length) return { title: options.title, steps: [] };
  const existing = matches[0];
  return {
    title: options.title,
    sectionId: existing?.id,
    steps: [
      ...(!existing
        ? [
            {
              op: 'create',
              createsSection: true,
              args: {
                kind: 'Section',
                title: options.title,
                mutation_key: makeKey(),
                data: { ...options.scope, position: nextSectionPosition(options.sections) },
              },
            },
          ]
        : []),
      ...tasks.map((record) => ({
        op: 'update',
        resolveSection: true,
        args: {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: makeKey(),
          data: { section_id: existing?.id || null, section: null },
        },
      })),
    ],
  };
}
