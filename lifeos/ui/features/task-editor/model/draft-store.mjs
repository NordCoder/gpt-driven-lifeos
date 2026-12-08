import { localDate } from '../../../config.mjs';

export const draftCache = new Map();
export function clearTaskDraft(record, defaults = {}) {
  draftCache.delete(getDraftKey(record, defaults));
}

export function getDraftKey(record, defaults) {
  if (record?.id) return `record:${record.id}`;
  const data = defaults.data || {};
  return JSON.stringify([
    'new',
    defaults.area_id || '',
    defaults.project_id || '',
    data.subject_id || '',
    data.parent_id || '',
    localDate(data.scheduled_at) || '',
    data.scheduled_has_time ? data.scheduled_at : '',
    data.due_date || '',
    data.section_id || '',
    defaults.inlineScope || '',
  ]);
}
