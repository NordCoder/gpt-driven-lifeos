import React, { useState } from 'react';
import { NativeParameter } from './Parameters.jsx';
import { ChevronRight, Star, AlignLeft } from 'lucide-react';
import { AppearancePicker } from './AppearancePicker.jsx';
import { RecordField, ScopeSelect } from './RecordField.jsx';

// Presentation only: the owning RecordEditor retains the draft, original
// revision, validation and the single frozen request used for retries.
export function ProjectEditor({
  title,
  onTitleChange,
  data,
  onDataChange,
  areaId,
  onAreaChange,
  projectId,
  onParentChange,
  projectOptions,
  catalog,
  definition,
  disabled,
  onSave,
}) {
  const [advanced, setAdvanced] = useState(false);
  const areas = (catalog?.Area || []).filter((item) => !item.archived_at);
  const goals = (catalog?.Goal || []).filter((item) => !item.archived_at);
  const setField = (key, value) => onDataChange({ [key]: value });
  const name = (
    <label className="field-label project-name-field composer-title">
      <span className="sr-only">Title</span>
      <input
        value={title}
        placeholder="Project name"
        onChange={(event) => onTitleChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent?.isComposing && !event.shiftKey) {
            event.preventDefault();
            onSave();
          }
        }}
      />
    </label>
  );
  return (
    <fieldset className="record-editor-fields project-editor-fields" disabled={disabled}>
      {definition.icon && definition.color ? (
        <AppearancePicker kind="Project" data={data} onChange={onDataChange} nameField={name} />
      ) : (
        name
      )}
      <div className="scope-fields">
        <ScopeSelect
          label="Area"
          empty="No area"
          unavailable="Current area (unavailable)"
          value={areaId}
          options={areas}
          onChange={onAreaChange}
        />
        <ScopeSelect
          label="Parent project"
          empty="No parent"
          unavailable="Current project (unavailable)"
          value={projectId}
          options={projectOptions}
          onChange={onParentChange}
        />
      </div>
      {definition.description && (
        <NativeParameter label="Description" icon={AlignLeft} value={data.description}>
          <textarea
            aria-label="Description"
            rows={2}
            placeholder="Optional description"
            value={data.description ?? ''}
            onChange={(event) => setField('description', event.target.value || null)}
          />
        </NativeParameter>
      )}
      {definition.favorite && (
        <label className="project-favorite">
          <Star size={16} aria-hidden="true" />
          <span>Pin to Favorites</span>
          <input
            type="checkbox"
            checked={Boolean(data.favorite)}
            onChange={(event) => setField('favorite', event.target.checked)}
          />
        </label>
      )}
      {areaId &&
        data.goal_id &&
        goals.some(
          (goal) => goal.id === data.goal_id && goal.area_id && goal.area_id !== areaId,
        ) && (
          <p className="warning">
            This goal belongs to another area. The project keeps its own area and goal links;
            existing tasks are not moved.
          </p>
        )}
      <button
        type="button"
        className="editor-details-toggle project-advanced-toggle"
        aria-expanded={advanced}
        onClick={() => setAdvanced(!advanced)}
      >
        <ChevronRight size={16} className={advanced ? 'is-expanded' : ''} aria-hidden="true" />
        Advanced settings
      </button>
      {advanced && (
        <div className="project-advanced-fields">
          {definition.goal_id && (
            <ScopeSelect
              label="Goal"
              empty="No goal"
              unavailable="Current goal (unavailable)"
              value={data.goal_id}
              options={goals}
              onChange={(value) => setField('goal_id', value || null)}
            />
          )}
          {Object.entries(definition)
            .filter(
              ([key]) => !['icon', 'color', 'description', 'favorite', 'goal_id'].includes(key),
            )
            .map(([key, field]) => (
              <RecordField
                key={key}
                name={key}
                definition={field}
                value={data[key]}
                onChange={(value) => setField(key, value)}
              />
            ))}
        </div>
      )}
    </fieldset>
  );
}
