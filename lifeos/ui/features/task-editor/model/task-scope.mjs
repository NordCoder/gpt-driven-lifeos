import { isSubjectCollection } from '../../../pages/areas/area-model.mjs';

// Core allows independent area/project/subject relations. A section is valid
// when its declared scope matches one of them, or is global.
export function sectionMatchesTaskScope(section, scope) {
  if (!section || section.archived_at) return false;
  const type = section.data?.scope_type;
  const id = section.data?.scope_id;
  if (!type || type === 'global') return true;
  return (
    (type === 'project' && id === scope.project_id) ||
    (type === 'area' && id === scope.area_id) ||
    (type === 'subject' && id === scope.subject_id)
  );
}

export function sectionAfterScopeChange(sectionId, sections, scope) {
  if (!sectionId) return '';
  const section = sections.find((item) => item.id === sectionId);
  // An unknown section cannot be assumed compatible after an explicit move.
  return sectionMatchesTaskScope(section, scope) ? sectionId : '';
}

export function taskSubjectCollections(catalog = {}) {
  const areas = new Map((catalog.Area || []).map((area) => [area.id, area]));
  return (catalog.Collection || []).filter((collection) =>
    isSubjectCollection(collection, areas.get(collection.area_id)),
  );
}

// A new child or recurrence cannot inherit an inactive historical membership.
// Do not guess on a partial catalog; Core will validate a proposed reference.
export function inheritedActiveSection(data, sections, complete) {
  if (
    complete &&
    data?.section_id &&
    !sections.some((section) => section.id === data.section_id && !section.archived_at)
  ) {
    return { section_id: null, section: null };
  }
  return {};
}
