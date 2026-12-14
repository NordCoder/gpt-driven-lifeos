import { financeKinds } from '../../../domain/finance.mjs';

// The area title is presentation only. Explicit preferences override discovery.
export function isLegacySubjectCollection(collection) {
  if (!collection || collection.archived_at) return false;
  const fields = new Map((collection.data?.fields || []).map((field) => [field.key, field.type]));
  return (
    collection.title === 'Предметы' ||
    (fields.get('points') === 'number' &&
      fields.get('maximum') === 'number' &&
      ['status', 'select'].includes(fields.get('state')))
  );
}

export function isSubjectCollection(collection, area) {
  if (!collection || collection.archived_at) return false;
  if (area && collection.area_id !== area.id) return false;
  if (area?.data?.area_view && area.data.area_view !== 'study') return false;
  if (area?.data?.subject_collection_id) return collection.id === area.data.subject_collection_id;
  return isLegacySubjectCollection(collection);
}

export function resolveAreaView(area, tables, finance = {}) {
  const explicit = area.data?.area_view;
  const candidates = tables.items.filter((collection) => isSubjectCollection(collection, area));
  const selected = area.data?.subject_collection_id;
  const collection = candidates.length === 1 ? candidates[0] : null;
  let issue = '';
  if (selected && !collection && (!explicit || explicit === 'study'))
    issue = 'SUBJECT_COLLECTION_UNAVAILABLE';
  else if ((!explicit || explicit === 'study') && candidates.length > 1)
    issue = 'AMBIGUOUS_SUBJECT_COLLECTION';
  else if ((!explicit || explicit === 'study') && tables.partial && !selected)
    issue = 'SUBJECT_COLLECTION_PARTIAL';
  const mode =
    explicit ||
    (selected || candidates.length || issue
      ? 'study'
      : financeKinds.some((kind) => finance[kind]?.length)
        ? 'finance'
        : 'tasks');
  return {
    mode,
    collection: mode === 'study' && !issue ? collection : null,
    issue: mode === 'study' ? issue : '',
  };
}
