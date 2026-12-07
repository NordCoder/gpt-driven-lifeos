import { COMPONENTS, validateLayout } from '../../config.mjs';

export const names = {
  table: 'Table',
  list: 'List',
  board: 'Board',
  calendar: 'Calendar',
  chart: 'Chart',
  cards: 'Metric',
  text: 'Text',
};
const newKey = (layout) => {
  let index = 1;
  while (layout.some((block) => block.key === 'block_' + index)) index++;
  return 'block_' + index;
};

export function makeBlock(type, layout) {
  const block = { key: newKey(layout), type, title: names[type], span: type === 'cards' ? 1 : 2 };
  if (type === 'text') return { ...block, text: '' };
  block.source = { kind: 'Task' };
  if (type === 'board') block.group_by = 'data.status';
  if (type === 'calendar') block.date_field = 'data.due_date';
  if (type === 'chart')
    Object.assign(block, { group_by: 'data.status', aggregation: 'count', chart_type: 'bar' });
  if (type === 'cards') block.aggregation = 'count';
  return block;
}

export function parseDraft(value) {
  try {
    const layout = JSON.parse(value);
    if (
      !Array.isArray(layout) ||
      layout.length > 12 ||
      !layout.every(
        (block) =>
          block &&
          typeof block === 'object' &&
          !Array.isArray(block) &&
          typeof block.key === 'string' &&
          COMPONENTS.includes(block.type) &&
          [
            'title',
            'text',
            'group_by',
            'date_field',
            'value_field',
            'aggregation',
            'chart_type',
          ].every((key) => block[key] === undefined || typeof block[key] === 'string') &&
          (!block.source ||
            (typeof block.source === 'object' &&
              !Array.isArray(block.source) &&
              typeof block.source.kind === 'string')) &&
          ['columns', 'filters', 'formulas'].every(
            (key) =>
              block[key] === undefined ||
              (Array.isArray(block[key]) &&
                block[key].every(
                  (item) =>
                    item &&
                    typeof item === 'object' &&
                    !Array.isArray(item) &&
                    Object.values(item).every(
                      (value) =>
                        value === null || ['string', 'number', 'boolean'].includes(typeof value),
                    ),
                )),
          ) &&
          (!block.sort || (typeof block.sort === 'object' && typeof block.sort.field === 'string')),
      ) ||
      new Set(layout.map((block) => block.key)).size !== layout.length
    )
      return null;
    return layout;
  } catch {
    return null;
  }
}

export function validateDraft(value, kinds) {
  const layout = parseDraft(value);
  if (!layout) return { error: 'Invalid layout array or duplicate block keys.' };
  try {
    validateLayout(layout, kinds);
    if (new TextEncoder().encode(JSON.stringify({ layout })).length > 16384) {
      return { error: 'Layout exceeds the 16 KiB record data limit.' };
    }
    return { layout };
  } catch (caught) {
    return { error: 'Invalid layout: ' + (caught.field || 'configuration') };
  }
}

export function reorderBlocks(layout, active, over) {
  const from = layout.findIndex((block) => block.key === active);
  const to = layout.findIndex((block) => block.key === over);
  if (from < 0 || to < 0 || from === to) return layout;
  const next = [...layout];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function fieldOptions(block, schema, catalog) {
  const kind = block.source?.kind;
  const fields =
    kind === 'CollectionRecord'
      ? (catalog?.Collection || []).find((item) => item.id === block.source?.collection_id)?.data
          ?.fields || []
      : Object.entries(schema?.system?.[kind] || {}).map(([key, definition]) => ({
          key,
          ...definition,
        }));
  return [
    { value: 'title', label: 'Title' },
    { value: 'created_at', label: 'Created at' },
    { value: 'updated_at', label: 'Updated at' },
    ...fields.map((field) => ({
      value: 'data.' + field.key,
      label: field.label || field.key.replaceAll('_', ' '),
    })),
    ...(Array.isArray(block.formulas) ? block.formulas : [])
      .filter((formula) => typeof formula.key === 'string')
      .map((formula) => ({
        value: 'calc.' + formula.key,
        label: typeof formula.label === 'string' ? formula.label : formula.key,
      })),
  ];
}

export function historyLayouts(items, recordId, kinds) {
  return items.flatMap((entry) => {
    const record = entry.after;
    if (
      record?.id !== recordId ||
      record.kind !== 'WorkspacePage' ||
      !Array.isArray(record.data?.layout)
    )
      return [];
    const checked = validateDraft(JSON.stringify(record.data.layout), kinds);
    return checked.layout
      ? [{ revision: entry.revision, date: entry.created_at, layout: checked.layout }]
      : [];
  });
}
