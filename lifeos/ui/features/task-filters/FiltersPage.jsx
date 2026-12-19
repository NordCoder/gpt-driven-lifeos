import React, { useContext, useRef, useState } from 'react';
import {
  RotateCcw,
  BookmarkPlus,
  ArrowDownUp,
  CalendarDays,
  Tags,
  FolderKanban,
  CircleDot,
  Flag,
} from 'lucide-react';
import { SectionsContext } from '../../entities/task/contexts.mjs';
import { TASK_SORT_OPTIONS } from '../task-sections/sort-options.mjs';
import { ChoiceParameter } from '../record-editor/Parameters.jsx';
import styles from './FiltersPage.module.css';
import { SearchField } from '../../shared/ui/SearchField.jsx';
import { FilterPreferences } from './useFilterPreferences.mjs';
import { SavedFilters } from './SavedFilters.jsx';
import { defaultFilter, filterIsActive } from './saved-filters.mjs';
import { TaskListView } from '../../widgets/record-views/TaskListView.jsx';
import { taskLabels } from '../../entities/task/presentation.mjs';
import { todayKey } from '../../shared/lib/dates.mjs';
import { filterTasks, openTask } from './filter-model.mjs';
import { isTaskCancelled } from '../../entities/task/status.mjs';

export function FiltersPage({ records, catalog, onAdd, ...props }) {
  const [localSettings, setLocalSettings] = useState(defaultFilter);
  const preferences = useContext(FilterPreferences);
  const [nameEditor, setNameEditor] = useState(null);
  const creating = nameEditor?.mode === 'create';
  const saveButton = useRef(null);
  const { ordering, batchPending } = useContext(SectionsContext);
  const settings = preferences?.settings || localSettings;
  const setSettings = preferences?.onSettings || setLocalSettings;
  const update = (key, value) => setSettings({ ...settings, [key]: value });
  const { mode, label, project, status, priority, query: textQuery = '' } = settings;
  const hasCriteria = filterIsActive(settings);
  const criteriaChanged = hasCriteria || settings.sort !== defaultFilter.sort;
  const active = hasCriteria || Boolean(props.query);
  const tasks = records.Task || [];
  const labels = [
    ...new Set(
      tasks
        .filter(
          (task) =>
            openTask(task) ||
            (status === 'cancelled' && !task.archived_at && isTaskCancelled(task)),
        )
        .flatMap((task) => taskLabels(task.data?.labels)),
    ),
  ].sort();
  const projects = (catalog?.records.Project || []).filter((item) => !item.archived_at);
  const statuses = [
    ...new Set(
      tasks
        .filter((task) => openTask(task) || (!task.archived_at && isTaskCancelled(task)))
        .map((task) => String(task.data?.status || 'todo').toLowerCase()),
    ),
  ].sort();
  const filtered = filterTasks(tasks, { ...settings, today: todayKey() });
  const missingProject =
    project &&
    !['inbox', 'no-project'].includes(project) &&
    !projects.some((item) => item.id === project);
  const missingLabel = label && !labels.includes(label);
  return (
    <section className={'filters-page ' + styles.page}>
      <div className={styles.search}>
        <SearchField
          aria-label="Filter task text"
          placeholder="Filter…"
          maxLength={300}
          value={textQuery}
          onChange={(value) => update('query', value)}
        />
        <button
          className="ghost-button"
          aria-label="Clear saved-filter criteria"
          title="Reset filters"
          data-active={criteriaChanged || undefined}
          type="button"
          onClick={() => setSettings(defaultFilter)}
        >
          <RotateCcw size={17} aria-hidden="true" />
        </button>
        {preferences && (
          <button
            ref={saveButton}
            className="ghost-button"
            aria-label="Save current filter"
            title="Save current filter"
            aria-expanded={creating}
            type="button"
            onClick={() => setNameEditor(creating ? null : { mode: 'create' })}
          >
            <BookmarkPlus size={19} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className={'parameter-strip ' + styles.criteria}>
        <ChoiceParameter label="Tasks" icon={CalendarDays}>
          <select
            aria-label="Filter"
            value={mode}
            data-active={mode !== defaultFilter.mode || undefined}
            onChange={(event) => update('mode', event.target.value)}
          >
            <option value="all" data-caption="Tasks">
              All tasks
            </option>
            <option value="overdue" data-caption="Overdue">
              Overdue deadlines
            </option>
            <option value="today" data-caption="Today">
              Due or scheduled today
            </option>
            <option value="scheduled">Scheduled</option>
            <option value="deadline" data-caption="Deadline">
              Has deadline
            </option>
            <option value="undated">No date</option>
            <option value="waiting">Waiting</option>
            <option value="quick" data-caption="≤ 15 min">
              Quick tasks (15 min)
            </option>
          </select>
        </ChoiceParameter>
        <ChoiceParameter label="Label" icon={Tags}>
          <select
            aria-label="Label"
            value={label}
            data-active={label !== defaultFilter.label || undefined}
            onChange={(event) => update('label', event.target.value)}
          >
            <option value="">All labels</option>
            {missingLabel && <option value={label}>{label + ' (not in loaded tasks)'}</option>}
            {labels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </ChoiceParameter>
        <ChoiceParameter label="Project" icon={FolderKanban}>
          <select
            aria-label="Project"
            value={project}
            data-active={project !== defaultFilter.project || undefined}
            onChange={(event) => update('project', event.target.value)}
          >
            <option value="">All projects</option>
            <option value="inbox">Inbox</option>
            <option value="no-project">No project</option>
            {missingProject && <option value={project}>Unavailable project</option>}
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </ChoiceParameter>
        <ChoiceParameter label="Status" icon={CircleDot}>
          <select
            aria-label="Task status"
            value={status}
            data-active={status !== defaultFilter.status || undefined}
            onChange={(event) => update('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {status && !statuses.includes(status) && status !== 'cancelled' && (
              <option value={status}>{status}</option>
            )}
            {!statuses.includes('cancelled') && <option value="cancelled">cancelled</option>}
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </ChoiceParameter>
        <ChoiceParameter label="Priority" icon={Flag}>
          <select
            aria-label="Task priority"
            value={priority}
            data-active={priority !== defaultFilter.priority || undefined}
            onChange={(event) => update('priority', event.target.value)}
          >
            <option value="">All priorities</option>
            {['urgent', 'high', 'normal', 'low'].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </ChoiceParameter>
        <ChoiceParameter label="Sort" icon={ArrowDownUp}>
          <select
            value={settings.sort}
            data-active={settings.sort !== defaultFilter.sort || undefined}
            onChange={(event) => update('sort', event.target.value)}
            aria-label="Sort tasks"
            disabled={ordering || batchPending}
          >
            {TASK_SORT_OPTIONS.map(({ value, label }) => (
              <option
                key={value}
                value={value}
                data-caption={value === defaultFilter.sort ? 'Sort' : undefined}
              >
                {label}
              </option>
            ))}
          </select>
        </ChoiceParameter>
      </div>
      {(missingLabel || missingProject) && (
        <p className="warning" role="status">
          A selected label or project is not in the loaded catalog. Its exact filter is retained.
        </p>
      )}
      <SavedFilters
        editor={nameEditor}
        onEdit={(id) => setNameEditor({ mode: 'rename', id })}
        onClose={() => {
          setNameEditor(null);
          if (creating) saveButton.current?.focus({ preventScroll: true });
        }}
      />
      {active && !filtered.length && (
        <p className="planning-caption">
          New tasks use normal creation defaults. Clear search and filters to find them.
        </p>
      )}
      <TaskListView
        {...props}
        hideStatusFilter
        includeCancelled={status === 'cancelled'}
        disableOrder
        filteredView={active}
        sortMode={settings.sort}
        records={{ Task: filtered }}
        onAdd={onAdd}
      />
    </section>
  );
}
