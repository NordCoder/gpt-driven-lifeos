import React, { useEffect, useState } from 'react';
import { readAll } from '../../../shared/api/pagination.mjs';
import { parentOptions } from '../model/parent-options.mjs';
import { TaskChoiceSelect } from './TaskChoiceSelect.jsx';

export function ParentPicker({ record, scope, knownRows, value, onChange, mobile = false }) {
  const { project_id, area_id, subject_id } = scope;
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const key = JSON.stringify([project_id, area_id, subject_id, query, attempt]);
  useEffect(() => {
    let active = true;
    const source = {
      kind: 'Task',
      ...(project_id && { project_id }),
      ...(area_id && { area_id }),
      ...(subject_id && { subject_id }),
      ...(query && { query }),
    };
    readAll(source).then(
      (result) => {
        if (active) setSnapshot({ key, ...result });
      },
      () => {
        if (active) setSnapshot({ key, items: [], error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [project_id, area_id, subject_id, query, attempt, key]);
  const current = snapshot?.key === key ? snapshot : null;
  const choices = parentOptions(current?.items || [], record.id, scope, knownRows);
  const currentTitle = knownRows.find((row) => row.id === value)?.title;
  function search() {
    setQuery(draft.trim());
    setAttempt((number) => number + 1);
  }
  return (
    <div className="task-editor-fields">
      <label className="quick-add-menu-label">
        Search by title
        <input
          aria-label="Search parent tasks"
          maxLength={300}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (!event.nativeEvent?.isComposing) search();
            }
          }}
        />
      </label>
      <div className="quick-add-choice-row">
        <button type="button" onClick={search}>
          Find tasks
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft('');
            setQuery('');
            setAttempt((number) => number + 1);
          }}
        >
          Clear search
        </button>
      </div>
      <div className="quick-add-menu-label">
        Parent
        <TaskChoiceSelect
          mobile={mobile}
          aria-label="Parent"
          value={value}
          onValueChange={onChange}
        >
          <option value="">No parent (root task)</option>
          {value && !choices.some((row) => row.id === value) && (
            <option value={value}>{currentTitle || 'Current parent (not in results)'}</option>
          )}
          {choices.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title}
              {choices.some((other) => other.id !== row.id && other.title === row.title)
                ? ' · ' + row.id.slice(-8)
                : ''}
            </option>
          ))}
        </TaskChoiceSelect>
      </div>
      {!current && <p role="status">Loading parent tasks…</p>}
      {current?.partial && (
        <p role="status">Only the first 250 matching tasks are loaded. Refine the title search.</p>
      )}
      {current?.error && <p role="alert">Could not load parents. Choose Find tasks to retry.</p>}
      {current && !current.error && !choices.length && <p role="status">No eligible parents.</p>}
      <p className="planning-caption">
        Choose an open task with the same project, area and subject. Your own section is retained
        for use when the task becomes a root again. Existing links remain until you change them.
      </p>
    </div>
  );
}
