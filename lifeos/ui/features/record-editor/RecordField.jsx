import React from 'react';
import { localDate as dateKey } from '../../config.mjs';
import { labels } from '../../shared/config/record-labels.mjs';
import { statusText } from '../../entities/record/presentation.mjs';

export function RecordField({ name, definition, value, onChange }) {
  const label = definition.label || labels[name] || name.replaceAll('_', ' ');
  const type = definition.type;
  if (type === 'select' || type === 'status')
    return (
      <label className="field-label">
        {label}
        <select
          aria-label={label}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {definition.options?.map((option) => (
            <option value={option} key={option}>
              {statusText(option)}
            </option>
          ))}
        </select>
      </label>
    );
  if (type === 'checkbox')
    return (
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    );
  if (type === 'relations')
    return (
      <label className="field-label">
        {label}
        <textarea
          value={Array.isArray(value) ? value.join('\n') : ''}
          onChange={(event) => onChange(event.target.value.split(/\s+/).filter(Boolean))}
        />
      </label>
    );
  if (type === 'rating' || type === 'number' || type === 'integer')
    return (
      <label className="field-label">
        {label}
        <input
          type="number"
          value={value ?? ''}
          onChange={(event) =>
            onChange(event.target.value === '' ? null : Number(event.target.value))
          }
        />
      </label>
    );
  if (type === 'date')
    return (
      <label className="field-label">
        {label}
        <input
          type="date"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </label>
    );
  if (type === 'datetime')
    return (
      <label className="field-label">
        {label}
        <input
          type="datetime-local"
          value={
            value
              ? dateKey(value) +
                'T' +
                new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
              : ''
          }
          onChange={(event) =>
            onChange(event.target.value ? new Date(event.target.value).toISOString() : null)
          }
        />
      </label>
    );
  if (type === 'text' || !type)
    return (
      <label className="field-label">
        {label}
        {name === 'status' ? (
          <>
            <input
              list="task-status-options"
              value={value ?? ''}
              onChange={(event) => onChange(event.target.value || null)}
              placeholder="Type or choose a status"
            />
            <datalist id="task-status-options">
              <option value="todo" />
              <option value="doing" />
              <option value="done" />
              <option value="blocked" />
              <option value="waiting" />
              <option value="cancelled" />
            </datalist>
          </>
        ) : name === 'labels' ? (
          <>
            <input
              list="task-label-options"
              value={value ?? ''}
              onChange={(event) => onChange(event.target.value || null)}
              placeholder="Type #label or @status"
            />
            <datalist id="task-label-options">
              <option value="work" />
              <option value="study" />
              <option value="personal" />
              <option value="urgent" />
            </datalist>
          </>
        ) : (definition.max || 0) > 1000 ? (
          <textarea
            value={value ?? ''}
            onChange={(event) => onChange(event.target.value || null)}
            placeholder={label}
          />
        ) : (
          <input
            value={value ?? ''}
            onChange={(event) => onChange(event.target.value || null)}
            placeholder={name === 'repeat' ? 'Daily, weekly, каждый день, каждую пятницу…' : label}
          />
        )}
      </label>
    );
  return (
    <label className="field-label">
      {label}
      <input
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        placeholder={type}
      />
    </label>
  );
}
