import React from 'react';
import { LinkedNotes } from '../../features/record-editor/LinkedNotes.jsx';
import { DataView } from '../../widgets/record-views/DataView.jsx';

export function ProjectPage({ project, records, onOpen, onAdd, onComplete, query, view }) {
  return (
    <section className="project-view">
      {project?.data?.description && (
        <p className="space-description">{project.data.description}</p>
      )}
      <DataView
        kind="Task"
        records={{ Task: records.Task || [] }}
        onOpen={onOpen}
        onAdd={(kind, defaults = {}) =>
          onAdd(kind, defaults.preserveScope ? defaults : { project_id: project.id, ...defaults })
        }
        onComplete={onComplete}
        query={query}
        sortMode={view?.sort || 'manual'}
        statusFilter={view?.status || 'all'}
        hideSortControl
        hideStatusFilter
      />
      {project && <LinkedNotes key={project.id} owner={project} onAdd={onAdd} onOpen={onOpen} />}
    </section>
  );
}
