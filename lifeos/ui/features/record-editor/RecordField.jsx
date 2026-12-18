import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  CalendarClock,
  FolderKanban,
  Layers,
  ListFilter,
  Hash,
  Star,
  Tag,
  Folder,
  NotebookText,
  Link2,
  AlignLeft,
} from 'lucide-react';
import { FieldCaption, NativeParameter } from './Parameters.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { readAll } from '../../shared/api/pagination.mjs';
import { datetimeInputValue, parseDatetimeInput } from '../../shared/lib/planning-dates.mjs';
import { labels } from '../../shared/config/record-labels.mjs';
import { statusText } from '../../entities/record/presentation.mjs';

function RelationField({ label, target, value, onChange, multiple = false }) {
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setSnapshot(null);
    readAll({ kind: target }).then(
      (result) => {
        if (current) setSnapshot(result);
      },
      () => {
        if (current) setSnapshot({ items: [], error: true });
      },
    );
    return () => {
      current = false;
    };
  }, [target, attempt]);
  const records = (snapshot?.items || []).filter((row) => !row.archived_at);
  const selected = multiple && Array.isArray(value) ? value : [];
  return (
    <div className="field-label">
      {!snapshot && <Spinner size="xs" label="Loading related records" />}
      <NativeParameter
        label={label}
        icon={Link2}
        value={!multiple && records.find((item) => item.id === value)?.title}
      >
        <select
          aria-busy={!snapshot || undefined}
          aria-label={label}
          value={multiple ? '' : value || ''}
          onChange={(event) => {
            const id = event.target.value;
            if (multiple) {
              if (id && !selected.includes(id)) onChange([...selected, id]);
            } else onChange(id || null);
          }}
        >
          <option value="">{multiple ? 'Add linked record' : 'No relation'}</option>
          {!multiple && value && !records.some((row) => row.id === value) && (
            <option value={value}>Current reference (not loaded)</option>
          )}
          {records
            .filter((row) => !selected.includes(row.id))
            .map((row) => (
              <option key={row.id} value={row.id}>
                {row.title}
              </option>
            ))}
        </select>
      </NativeParameter>
      {multiple &&
        selected.map((id) => (
          <div className="relation-selected" key={id}>
            <span>
              {records.find((row) => row.id === id)?.title || 'Unavailable record: ' + id}
            </span>
            <button
              type="button"
              className="ghost-button"
              aria-label={'Remove relation ' + id}
              onClick={() => onChange(selected.filter((item) => item !== id))}
            >
              Remove
            </button>
          </div>
        ))}
      {snapshot?.partial && <small>Only the first 250 records are available here.</small>}
      {snapshot?.error && (
        <button type="button" className="ghost-button" onClick={() => setAttempt((n) => n + 1)}>
          Retry relations
        </button>
      )}
    </div>
  );
}

export function ScopeSelect({ label, empty, unavailable, value, options, onChange, required }) {
  return (
    <label className="field-label scope-choice">
      <FieldCaption icon={label === 'Area' ? Layers : FolderKanban}>
        {options.find((item) => item.id === value)?.title || (value ? unavailable : label)}
      </FieldCaption>
      <select
        aria-label={label}
        required={required}
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled={required}>
          {empty}
        </option>
        {value && !options.some((item) => item.id === value) && (
          <option value={value}>{unavailable}</option>
        )}
        {options.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RecordField({ name, definition, value, onChange, custom = false }) {
  const label = definition.label || labels[name] || name.replaceAll('_', ' ');
  const type = definition.type;
  const icon =
    { favorite: Star, folder: Folder, tags: Tag, notes: NotebookText, description: AlignLeft }[
      name
    ] ||
    {
      date: CalendarDays,
      datetime: CalendarClock,
      number: Hash,
      rating: Hash,
      integer: Hash,
      url: Link2,
      relation: Link2,
      select: ListFilter,
      status: ListFilter,
    }[type] ||
    AlignLeft;
  const valueLabel = ['select', 'status'].includes(type)
    ? value
      ? statusText(value)
      : label
    : value == null
      ? label
      : String(value).replace('T00:00:00.000Z', '');
  const chip = {
    label,
    icon,
    value: type === 'datetime' && value ? datetimeInputValue(value).replace('T', ' ') : valueLabel,
  };
  const caption = <FieldCaption icon={icon}>{label}</FieldCaption>;
  if (type === 'relation' && custom)
    return (
      <RelationField label={label} target={definition.target} value={value} onChange={onChange} />
    );
  if (type === 'multi_select') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset className="field-label">
        <legend>{label}</legend>
        {(definition.options || []).map((option) => (
          <label className="checkbox-field" key={option}>
            <input
              type="checkbox"
              checked={selected.includes(option)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, option]
                    : selected.filter((item) => item !== option),
                )
              }
            />
            {option}
          </label>
        ))}
      </fieldset>
    );
  }
  if (type === 'url' && custom)
    return (
      <NativeParameter {...chip}>
        <input
          type="url"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </NativeParameter>
    );
  if (type === 'select' || type === 'status')
    return (
      <NativeParameter {...chip}>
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
      </NativeParameter>
    );
  if (type === 'checkbox')
    return (
      <label className="checkbox-field parameter-toggle">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        {caption}
      </label>
    );
  if (type === 'relations')
    return (
      <RelationField
        multiple
        label={label}
        target={definition.target}
        value={value}
        onChange={onChange}
      />
    );
  if (type === 'rating' || type === 'number' || type === 'integer')
    return (
      <NativeParameter {...chip}>
        <input
          type="number"
          min={type === 'rating' ? 1 : definition.min}
          max={type === 'rating' ? 10 : definition.max}
          step={type === 'number' ? 'any' : 1}
          value={value ?? ''}
          onChange={(event) =>
            onChange(event.target.value === '' ? null : Number(event.target.value))
          }
        />
      </NativeParameter>
    );
  if (type === 'date')
    return (
      <NativeParameter {...chip}>
        <input
          type="date"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </NativeParameter>
    );
  if (type === 'datetime')
    return (
      <NativeParameter {...chip}>
        <input
          type="datetime-local"
          value={datetimeInputValue(value)}
          onChange={(event) => onChange(parseDatetimeInput(event.target.value))}
        />
      </NativeParameter>
    );
  if (
    (type === 'text' || !type) &&
    !['labels', 'status'].includes(name) &&
    (definition.max || 0) <= 1000
  )
    return (
      <NativeParameter {...chip}>
        <input
          value={value ?? ''}
          placeholder={label}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </NativeParameter>
    );
  if ((type === 'text' || !type) && (definition.max || 0) > 1000)
    return (
      <NativeParameter {...chip}>
        <textarea
          rows={2}
          placeholder={label}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </NativeParameter>
    );
  if (type === 'text' || !type)
    return (
      <label className="field-label">
        {caption}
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
        ) : null}
      </label>
    );
  return (
    <NativeParameter {...chip}>
      <input
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        placeholder={label}
      />
    </NativeParameter>
  );
}
