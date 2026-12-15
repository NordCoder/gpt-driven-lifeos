import { localDate } from '../../../config.mjs';

export const draftCache = new Map();
// Closed drafts are never inferred from the current route. File objects stay in this tab.
export const closedTaskDrafts = new Map();
let nextId = 0;
export function shelveTask(defaults, snapshot) {
  const id = defaults.draftId ?? ++nextId;
  closedTaskDrafts.delete(id);
  if (!snapshot.title.trim() && !snapshot.description.trim() && !snapshot.files?.length) return;
  const scope = { ...defaults };
  delete scope.inlineScope;
  delete scope.draftId;
  closedTaskDrafts.set(id, { id, defaults: scope, snapshot });
}
export function clearTaskDraft(record, defaults = {}) {
  if (!record) closedTaskDrafts.delete(defaults.draftId);
  draftCache.delete(getDraftKey(record, defaults));
  if (record?.id) {
    for (const key of draftCache.keys())
      if (key.startsWith('record:' + record.id + ':')) draftCache.delete(key);
  }
}

export function getDraftKey(record, defaults) {
  if (record?.id) return `record:${record.id}:${record.revision ?? 'unknown'}`;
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
