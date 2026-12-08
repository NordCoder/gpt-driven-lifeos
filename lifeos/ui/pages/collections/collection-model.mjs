import { matchesRecord } from '../../entities/task/query.mjs';
import { checkSchemaEvolution, validateFields } from '../../../schema.mjs';

export function parseFieldsDraft(value) {
  try {
    const fields = JSON.parse(value);
    return Array.isArray(fields) && fields.every((field) => field && typeof field === 'object')
      ? fields
      : null;
  } catch {
    return null;
  }
}

export function checkedFields(value, previous = []) {
  const fields = parseFieldsDraft(value);
  if (!fields) throw Error('Field definitions must be a JSON array.');
  validateFields(fields);
  checkSchemaEvolution(previous, fields);
  return fields;
}

export function addField(fields) {
  let index = 1;
  while (fields.some((field) => field.key === 'field_' + index)) index++;
  return [...fields, { key: 'field_' + index, label: 'New field', type: 'text' }];
}

export function changeFieldType(field, type, kinds) {
  const next = { key: field.key, label: field.label, type };
  if (['select', 'status', 'multi_select'].includes(type)) next.options = ['Option 1'];
  if (type === 'relation') next.target = kinds.includes('Task') ? 'Task' : kinds[0];
  return next;
}

export function collectionRows(rows, query, sort, descending) {
  const value = (row) => (sort === 'title' ? row.title : row.data?.[sort]);
  return rows
    .filter((row) => !row.archived_at && matchesRecord(row, query))
    .sort((a, b) => {
      const left = value(a);
      const right = value(b);
      if (left == null || left === '') {
        if (right != null && right !== '') return 1;
      } else if (right == null || right === '') return -1;
      else {
        const order =
          typeof left === 'number' && typeof right === 'number'
            ? left - right
            : String(left).localeCompare(String(right), undefined, { numeric: true });
        if (order) return descending ? -order : order;
      }
      return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    });
}
