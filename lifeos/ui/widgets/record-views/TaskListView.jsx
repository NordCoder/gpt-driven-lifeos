import React, { useContext, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Icon } from '../../shared/ui/Icon.jsx';
import { EmptyState as Empty } from '../../shared/ui/EmptyState.jsx';
import { statusText } from '../../entities/record/presentation.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { TaskTree } from './TaskTree.jsx';
import { groupTasksBySection, childTaskDefaults } from '../../entities/task/tree.mjs';
import { SectionsContext } from '../../entities/task/contexts.mjs';

export function TaskListView({ records, onOpen, onAdd, onComplete, query }) {
  const [filter, setFilter] = useState('all'),
    [collapsed, setCollapsed] = useState({}),
    [folded, setFolded] = useState({}),
    [form, setForm] = useState(null),
    [sectionError, setSectionError] = useState(''),
    [saving, setSaving] = useState(false);
  const { sections: allSections, scope, change } = useContext(SectionsContext);
  const sections = allSections
    .filter(
      (section) =>
        section.data.scope_type === scope.scope_type &&
        (section.data.scope_id || null) === (scope.scope_id || null),
    )
    .sort(
      (a, b) => (a.data.position || 0) - (b.data.position || 0) || a.title.localeCompare(b.title),
    );
  const all = (records.Task || []).filter(
    (record) => !isTaskDone(record) && record.data?.status !== 'cancelled',
  );
  const normalized = (query || '').toLocaleLowerCase();
  const statuses = [...new Set(all.map((record) => record.data?.status).filter(Boolean))];
  const filtered = all.filter(
    (record) =>
      (record.title.toLocaleLowerCase().includes(normalized) ||
        Object.values(record.data || {}).some((value) =>
          String(value).toLocaleLowerCase().includes(normalized),
        )) &&
      (filter === 'all' || record.data?.status === filter),
  );
  const grouped = groupTasksBySection(filtered, sections);
  const saveSection = async (event) => {
    event.preventDefault();
    if (!form?.title.trim() || saving) return;
    setSaving(true);
    setSectionError('');
    try {
      await change(form.record ? 'rename' : 'create', {
        record: form.record,
        title: form.title.trim(),
        scope,
        position: sections.length ? Math.max(...sections.map((s) => s.data.position || 0)) + 1 : 0,
      });
      setForm(null);
    } catch (error) {
      setSectionError(error.code || error.message || 'Could not save section');
    } finally {
      setSaving(false);
    }
  };
  const addChild = (parent) => onAdd('Task', childTaskDefaults(parent));
  return (
    <section className="data-view task-list-view">
      <div className="view-toolbar">
        <div>
          <span className="kicker">TASKS</span>
          <h2>
            {filtered.length} {filtered.length === 1 ? 'task' : 'tasks'}
          </h2>
        </div>
        <div className="toolbar-actions">
          {statuses.length > 0 && (
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {statusText(status)}
                </option>
              ))}
            </select>
          )}
          <button
            className="cancel"
            onClick={() => {
              setSectionError('');
              setForm({ title: '' });
            }}
          >
            Add section
          </button>
          <button className="add" onClick={() => onAdd('Task')}>
            <Icon name="plus" />
            New task
          </button>
        </div>
      </div>
      {form && (
        <form className="section-form" onSubmit={saveSection}>
          <label className="sr-only" htmlFor="section-title">
            Section name
          </label>
          <input
            id="section-title"
            autoFocus
            maxLength={100}
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            placeholder="Section name"
          />
          <button className="add" disabled={saving}>
            Save
          </button>
          <button type="button" className="cancel" onClick={() => setForm(null)}>
            Cancel
          </button>
        </form>
      )}
      {sectionError && (
        <p className="form-error" role="alert">
          {sectionError}
        </p>
      )}
      {[...grouped.values()].length ? (
        <div className="task-sections">
          {[...grouped.values()].map((section, index) => {
            const isCollapsed = Boolean(collapsed[section.key]);
            return (
              <section className="task-section" key={section.key}>
                <div className="section-header-row">
                  <button
                    className="section-head"
                    aria-expanded={!isCollapsed}
                    onClick={() =>
                      setCollapsed((value) => ({ ...value, [section.key]: !value[section.key] }))
                    }
                  >
                    <span className={'section-chevron' + (isCollapsed ? ' collapsed' : '')}>
                      <ChevronRight size={17} />
                    </span>
                    <span className="section-title">
                      <b>{section.title}</b>
                    </span>
                    <span className="section-count">{section.rows.length}</span>
                  </button>
                  {section.key.startsWith('legacy:') && (
                    <div className="section-tools">
                      <button
                        onClick={() =>
                          void change('convert', {
                            title: section.title,
                            tasks: section.rows,
                            scope,
                            sections,
                          }).catch(() => {})
                        }
                      >
                        Save section
                      </button>
                    </div>
                  )}
                  {section.record && (
                    <div className="section-tools">
                      <button
                        aria-label={`Rename ${section.title}`}
                        onClick={() => setForm({ record: section.record, title: section.title })}
                      >
                        Edit
                      </button>
                      <button
                        aria-label={`Move ${section.title} up`}
                        disabled={sections.indexOf(section.record) === 0}
                        onClick={() =>
                          void change('move', {
                            record: section.record,
                            direction: -1,
                            sections,
                          }).catch(() => {})
                        }
                      >
                        ↑
                      </button>
                      <button
                        aria-label={`Move ${section.title} down`}
                        disabled={sections.indexOf(section.record) === sections.length - 1}
                        onClick={() =>
                          void change('move', {
                            record: section.record,
                            direction: 1,
                            sections,
                          }).catch(() => {})
                        }
                      >
                        ↓
                      </button>
                    </div>
                  )}
                </div>
                {!isCollapsed && (
                  <div className="section-rows">
                    <TaskTree
                      rows={section.rows}
                      folded={folded}
                      onToggle={(id) => setFolded((value) => ({ ...value, [id]: !value[id] }))}
                      onOpen={onOpen}
                      onComplete={onComplete}
                      onAddSubtask={addChild}
                    />
                  </div>
                )}
                <button
                  className="section-add"
                  onClick={() =>
                    onAdd('Task', {
                      data: section.record
                        ? { section_id: section.record.id }
                        : section.key.startsWith('legacy:')
                          ? { section: section.title }
                          : {},
                    })
                  }
                >
                  <Icon name="plus" /> Add task
                </button>
              </section>
            );
          })}
        </div>
      ) : (
        <Empty
          title={query ? 'No matches' : 'Nothing here yet'}
          detail={query ? 'Try a different search.' : 'Create a task or add a section.'}
          onAdd={() => onAdd('Task')}
        />
      )}
    </section>
  );
}
