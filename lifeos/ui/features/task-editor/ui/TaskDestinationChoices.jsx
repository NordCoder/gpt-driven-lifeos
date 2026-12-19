import React from 'react';
import { taskLists } from '../../../../domain/task-lists.mjs';
import { Spinner } from '../../../shared/ui/Spinner.jsx';
import { sectionMatchesTaskScope } from '../model/task-scope.mjs';
import { TaskChoiceSelect } from './TaskChoiceSelect.jsx';

export function TaskSectionChoice({ mobile, scope, sections, value, onChange }) {
  const eligible = sections.filter((section) => sectionMatchesTaskScope(section, scope));
  return (
    <div className="task-editor-fields">
      <div className="quick-add-menu-label">
        Section
        <TaskChoiceSelect
          mobile={mobile}
          aria-label="Section"
          value={value}
          onValueChange={onChange}
        >
          <option value="">No section</option>
          {value && !eligible.some((section) => section.id === value) && (
            <option value={value}>Current section (unavailable)</option>
          )}
          {eligible.map((section) => (
            <option value={section.id || section.key} key={section.id || section.key}>
              {section.title}
            </option>
          ))}
        </TaskChoiceSelect>
      </div>
    </div>
  );
}

export function TaskDestinationChoices({
  mobile,
  scope,
  projects,
  areas = [],
  subjects,
  keepLinks,
  onKeepLinks,
  onChange,
  children,
}) {
  const { project_id: projectId = '', area_id: areaId = '', subject_id: subject = '' } = scope;
  const areaName = areas.find((area) => area.id === areaId)?.title;
  return (
    <>
      <div className="task-destinations">
        {[{ id: '', title: 'Inbox' }, ...taskLists].map((list) => (
          <button
            type="button"
            className="ghost-button"
            key={list.id}
            aria-pressed={!projectId && !subject && areaId === list.id}
            onClick={() => onChange('destination', list.id)}
          >
            {list.title}
          </button>
        ))}
      </div>
      <div className="quick-add-menu-label">
        Project
        <TaskChoiceSelect
          mobile={mobile}
          aria-label="Project"
          value={projectId}
          onValueChange={(value) => onChange('project_id', value)}
        >
          {(keepLinks || !mobile) && (
            <option value="">{keepLinks ? 'No project' : 'Choose project'}</option>
          )}
          {projectId && !projects.some((project) => project.id === projectId) && (
            <option value={projectId}>Current project</option>
          )}
          {projects.map((project) => (
            <option value={project.id} key={project.id}>
              {project.title}
            </option>
          ))}
        </TaskChoiceSelect>
      </div>
      <div className="quick-add-menu-label">
        Area
        <TaskChoiceSelect
          mobile={mobile}
          aria-label="Area"
          searchable={areas.length > 8}
          value={areaId}
          onValueChange={(value) => onChange('area_id', value)}
        >
          {(keepLinks || !mobile) && (
            <option value="">{keepLinks ? 'No area' : 'Choose area'}</option>
          )}
          {areaId &&
            !taskLists.some((list) => list.id === areaId) &&
            !areas.some((area) => area.id === areaId) && (
              <option value={areaId}>Current area</option>
            )}
          {areas
            .filter((area) => !area.archived_at && !taskLists.some((list) => list.id === area.id))
            .map((area) => (
              <option value={area.id} key={area.id}>
                {area.title}
              </option>
            ))}
        </TaskChoiceSelect>
      </div>
      {subjects.tables.length > 1 && (
        <div className="quick-add-menu-label">
          Subject collection
          <TaskChoiceSelect
            mobile={mobile}
            aria-label="Subject collection"
            searchable={subjects.tables.length > 8}
            value={subjects.table}
            onValueChange={subjects.setTable}
          >
            <option value="">Choose subject collection</option>
            {subjects.tables.map((table) => (
              <option value={table.id} key={table.id}>
                {table.title}
                {areaName ? ' · ' + areaName : ''}
              </option>
            ))}
          </TaskChoiceSelect>
        </div>
      )}
      {subjects.table && (
        <div className="quick-add-menu-label">
          Subject
          <TaskChoiceSelect
            mobile={mobile}
            aria-label="Subject"
            key={subjects.table}
            searchable={subjects.result?.items.length > 8}
            value={subject}
            onValueChange={(value) => onChange('subject_id', value)}
          >
            <option value="">No subject</option>
            {subject && !subjects.result?.items.some((row) => row.id === subject) && (
              <option value={subject}>Current subject</option>
            )}
            {(subjects.result?.items || [])
              .filter((row) => !row.archived_at)
              .map((row) => (
                <option value={row.id} key={row.id}>
                  {row.title}
                </option>
              ))}
          </TaskChoiceSelect>
        </div>
      )}
      {subjects.table && !subjects.result && (
        <div className="ui-local-loading">
          <Spinner label="Loading subjects" />
        </div>
      )}
      {subjects.result?.partial && <p className="planning-caption">Subject list is partial.</p>}
      {subjects.result?.error && (
        <button type="button" onClick={subjects.retry}>
          Retry subjects
        </button>
      )}
      {children}
      {onKeepLinks && !taskLists.some((list) => list.id === areaId) && (
        <label className="task-preserve-links">
          <input
            type="checkbox"
            checked={keepLinks}
            onChange={(event) => onKeepLinks(event.target.checked)}
          />
          Keep other links
        </label>
      )}
    </>
  );
}
