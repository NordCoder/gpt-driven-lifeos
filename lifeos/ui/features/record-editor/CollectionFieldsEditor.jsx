import React from 'react';
import {
  addField,
  changeFieldType,
  parseFieldsDraft,
} from '../../pages/collections/collection-model.mjs';

export function CollectionFieldsEditor({ value, onChange, original = [], types, kinds }) {
  const fields = parseFieldsDraft(value);
  const setFields = (next) => onChange(JSON.stringify(next, null, 2));
  const patch = (index, update) =>
    setFields(fields.map((field, i) => (i === index ? { ...field, ...update } : field)));
  return (
    <section className="collection-schema-editor" aria-label="Collection fields">
      <h3>Fields</h3>
      <p className="planning-caption">
        Existing keys and types are protected. Rename labels or add fields and options without
        changing stored rows.
      </p>
      {fields?.map((field, index) => {
        const locked = original.some((item) => item.key === field.key);
        const number = index + 1;
        return (
          <div className="collection-schema-field" key={index}>
            <label className="field-label">
              Label
              <input
                aria-label={'Field ' + number + ' label'}
                value={field.label || ''}
                maxLength={100}
                onChange={(event) => patch(index, { label: event.target.value })}
              />
            </label>
            <label className="field-label">
              Key
              <input
                aria-label={'Field ' + number + ' key'}
                value={field.key || ''}
                disabled={locked}
                onChange={(event) => patch(index, { key: event.target.value })}
              />
            </label>
            <label className="field-label">
              Type
              <select
                aria-label={'Field ' + number + ' type'}
                value={field.type || ''}
                disabled={locked}
                onChange={(event) =>
                  setFields(
                    fields.map((item, i) =>
                      i === index ? changeFieldType(item, event.target.value, kinds) : item,
                    ),
                  )
                }
              >
                {types.map((type) => (
                  <option key={type} value={type}>
                    {type.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            {['select', 'status', 'multi_select'].includes(field.type) && (
              <label className="field-label">
                Options (one per line)
                <textarea
                  aria-label={'Field ' + number + ' options'}
                  value={(Array.isArray(field.options) ? field.options : []).join('\n')}
                  onChange={(event) => patch(index, { options: event.target.value.split('\n') })}
                />
              </label>
            )}
            {field.type === 'relation' && (
              <label className="field-label">
                Related record type
                <select
                  aria-label={'Field ' + number + ' target'}
                  value={field.target || ''}
                  disabled={locked}
                  onChange={(event) => patch(index, { target: event.target.value })}
                >
                  {kinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="ghost-button"
              disabled={locked}
              aria-label={'Remove field ' + number}
              title={
                locked ? 'Existing fields cannot be removed without a schema migration' : undefined
              }
              onClick={() => setFields(fields.filter((_, i) => i !== index))}
            >
              Remove field
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="ghost-button"
        disabled={!fields || fields.length >= 40}
        onClick={() => setFields(addField(fields))}
      >
        + Add field
      </button>
      <label className="field-label">
        Field definitions
        <textarea
          aria-label="Field definitions"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
        />
      </label>
      {!fields && <p className="form-error">Fix the JSON array to use the field editor.</p>}
    </section>
  );
}
