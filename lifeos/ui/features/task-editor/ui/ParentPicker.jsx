import React, { useMemo } from 'react';
import { Spinner } from '../../../shared/ui/Spinner.jsx';
import { parentOptions } from '../model/parent-options.mjs';
import { useTaskChoices } from '../model/useTaskChoices.mjs';
import { TaskChoiceSelect } from './TaskChoiceSelect.jsx';

function optionLabels(rows) {
  const counts = new Map();
  for (const { title } of rows) counts.set(title, (counts.get(title) || 0) + 1);
  return rows.map(({ id, title }) => (
    <option key={id} value={id}>
      {counts.get(title) > 1 ? title + ' · ' + id.slice(-8) : title}
    </option>
  ));
}

export function ParentPicker({ record, scope, knownRows, value, onChange, mobile = false }) {
  const { project_id, area_id, subject_id } = scope;
  const source = useMemo(
    () => ({
      kind: 'Task',
      exact_task_scope: true,
      ...(project_id && { project_id }),
      ...(area_id && { area_id }),
      ...(subject_id && { subject_id }),
    }),
    [project_id, area_id, subject_id],
  );
  const { result, retry } = useTaskChoices(source);
  const choices = useMemo(
    () => (result ? parentOptions(result.items, record.id, source, knownRows) : []),
    [result, record.id, source, knownRows],
  );
  const missing = value && !choices.some((row) => row.id === value);
  return (
    <div className="task-editor-fields">
      <TaskChoiceSelect
        mobile={mobile}
        aria-label="Parent"
        searchLabel="Search parent tasks"
        value={value}
        onValueChange={onChange}
      >
        <option value="">No parent</option>
        {missing && (
          <option value={value}>
            {knownRows.find((row) => row.id === value)?.title || 'Current parent'}
          </option>
        )}
        {optionLabels(choices)}
      </TaskChoiceSelect>
      {!result && <Spinner label="Loading parent tasks" />}
      {result?.error && (
        <div role="alert">
          Could not load parents.
          <button type="button" className="ghost-button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {result && !result.error && !choices.length && (
        <p role="status" className="planning-caption">
          No eligible parents.
        </p>
      )}
    </div>
  );
}
