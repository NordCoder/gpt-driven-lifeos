import { getRouteTitle } from '../navigation.mjs';
import { projectAncestors } from '../../features/workspace-navigation/project-tree.mjs';
import { recordAppearance } from '../../../domain/appearance.mjs';
import {
  parseNotesRoute,
  parseDocumentRoute,
  noteSpaceRoute,
} from '../../features/notes/notes-routes.mjs';

export function workspaceHeading(workspace, catalog = {}) {
  const { active, loadedView, error } = workspace;
  const fallback = { title: getRouteTitle(active), parents: [] };
  if (loadedView !== active || error) return fallback;

  const documentId = parseDocumentRoute(active);
  if (documentId) {
    const note = workspace.records?.JournalEntry?.find((row) => row.id === documentId);
    if (note)
      return {
        title: note.title,
        parents: [{ title: 'Notes', route: noteSpaceRoute(note) }],
      };
  }
  const notes = parseNotesRoute(active);
  if (notes?.ownerId && workspace.selectedNoteOwner?.id === notes.ownerId) {
    const owner = workspace.selectedNoteOwner;
    return {
      title: 'Notes',
      parents:
        notes.type === 'task' || owner.archived_at
          ? []
          : [{ title: owner.title, route: notes.type + ':' + owner.id }],
    };
  }

  const records = catalog.records || {};
  const find = (kind, id) =>
    id && (records[kind] || []).find((record) => record.id === id && !record.archived_at);
  const [route, id] = active.split(':');
  const record =
    {
      area: workspace.selectedArea,
      project: workspace.selectedProject,
      goal: workspace.selectedGoal,
      subject: workspace.selectedSubject,
      collection: workspace.selectedCollection,
      page: workspace.dashboard?.page,
      home: workspace.dashboard?.page,
    }[route] || null;
  if (!record || record.archived_at || (id && record.id !== id)) return fallback;

  const parents = [];
  const append = (kind, parent) => {
    if (parent) parents.push({ title: parent.title, route: kind + ':' + parent.id });
  };
  if (route === 'project') {
    const ancestors = projectAncestors(record, records.Project || []);
    const root = ancestors[0] || record;
    const goal = find('Goal', root.data?.goal_id);
    append('area', find('Area', root.area_id || goal?.area_id));
    append('goal', goal);
    for (const parent of ancestors) append('project', parent);
  } else if (route === 'subject') {
    const collection = workspace.selectedCollection;
    const area = find('Area', collection?.area_id);
    if (area) append('area', area);
    else if (collection && !collection.archived_at) append('collection', collection);
  } else if (route === 'goal' || route === 'collection' || route === 'page' || route === 'home') {
    append('area', find('Area', record.area_id));
  }
  const appearance = recordAppearance(record);
  return { title: record.title || fallback.title, parents, ...(appearance ? { appearance } : {}) };
}
