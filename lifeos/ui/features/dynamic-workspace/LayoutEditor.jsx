import React, { useState } from 'react';
import { COMPONENTS } from '../../config.mjs';
import { PRESETS, presetLayout } from '../../presets.mjs';

const names = {
  table: 'Table',
  list: 'List',
  board: 'Board',
  calendar: 'Calendar',
  chart: 'Chart',
  cards: 'Metric',
  text: 'Text',
};
const newKey = (layout) => {
  let index = 1;
  while (layout.some((block) => block.key === 'block_' + index)) index++;
  return 'block_' + index;
};

export function makeBlock(type, layout) {
  const block = { key: newKey(layout), type, title: names[type], span: type === 'cards' ? 1 : 2 };
  if (type === 'text') return { ...block, text: '' };
  block.source = { kind: 'Task' };
  if (type === 'board') block.group_by = 'data.status';
  if (type === 'calendar') block.date_field = 'data.due_date';
  if (type === 'chart')
    Object.assign(block, { group_by: 'data.status', aggregation: 'count', chart_type: 'bar' });
  if (type === 'cards') block.aggregation = 'count';
  return block;
}

export function LayoutEditor({ value, onChange, kinds, catalog, disabled }) {
  const [type, setType] = useState('list');
  const [template, setTemplate] = useState('projects');
  const [currency, setCurrency] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [templateError, setTemplateError] = useState('');
  let layout = null;
  try {
    const parsed = JSON.parse(value);
    if (
      Array.isArray(parsed) &&
      parsed.every(
        (block) =>
          block &&
          typeof block === 'object' &&
          !Array.isArray(block) &&
          COMPONENTS.includes(block.type) &&
          [
            'title',
            'text',
            'group_by',
            'date_field',
            'value_field',
            'aggregation',
            'chart_type',
          ].every((key) => block[key] === undefined || typeof block[key] === 'string') &&
          (!block.source ||
            (typeof block.source === 'object' && typeof block.source.kind === 'string')),
      )
    )
      layout = parsed;
  } catch {
    // Invalid drafts remain editable in the JSON panel.
  }
  const setLayout = (next) => onChange(JSON.stringify(next, null, 2));
  const patch = (index, fields) =>
    setLayout(layout.map((block, i) => (i === index ? { ...block, ...fields } : block)));
  const move = (index, direction) => {
    const next = [...layout];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setLayout(next);
  };
  const collections = catalog?.Collection || [];
  const sourceKinds = kinds.filter((kind) => kind !== 'WorkspacePage');
  return (
    <fieldset className="layout-editor" disabled={disabled}>
      <legend>Page layout</legend>
      <div className="layout-editor-template">
        <label>
          Template
          <select value={template} onChange={(event) => setTemplate(event.target.value)}>
            {Object.entries(PRESETS)
              .filter(([key]) => key !== 'week' && key !== 'today')
              .map(([key, preset]) => (
                <option key={key} value={key}>
                  {preset.title}
                </option>
              ))}
          </select>
        </label>
        {template === 'finance' && (
          <label>
            Currency
            <input
              maxLength={3}
              placeholder="RUB"
              value={currency}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            />
          </label>
        )}
        {template === 'study' && (
          <label>
            Collection
            <select value={collectionId} onChange={(event) => setCollectionId(event.target.value)}>
              <option value="">Choose collection</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className="cancel"
          disabled={!layout}
          onClick={() => {
            if (layout.length && !window.confirm('Replace all blocks with this template?')) return;
            try {
              if (template === 'finance' && !/^[A-Z]{3}$/.test(currency))
                throw Error('Choose a currency');
              setLayout(
                presetLayout(template, {
                  currency: currency || undefined,
                  collection: collections.find((collection) => collection.id === collectionId),
                }),
              );
              setTemplateError('');
            } catch {
              setTemplateError('Could not apply template. Check its options.');
            }
          }}
        >
          Use template
        </button>
      </div>
      {templateError && (
        <p role="alert" className="form-error">
          {templateError}
        </p>
      )}
      {layout?.map((block, index) => (
        <div className="layout-editor-block" key={index}>
          <div className="layout-editor-block-heading">
            <small>
              {index + 1} · {names[block.type] || block.type}
            </small>
            <div className="toolbar-actions">
              <button
                type="button"
                className="ghost-button"
                aria-label={'Move block ' + (index + 1) + ' up'}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="ghost-button"
                aria-label={'Move block ' + (index + 1) + ' down'}
                disabled={index === layout.length - 1}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="ghost-button"
                aria-label={'Remove block ' + (index + 1)}
                onClick={() => setLayout(layout.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          </div>
          <label>
            Block title
            <input
              value={block.title || ''}
              onChange={(event) => patch(index, { title: event.target.value })}
            />
          </label>
          <label>
            Width
            <select
              value={block.span || 2}
              onChange={(event) => patch(index, { span: Number(event.target.value) })}
            >
              <option value={1}>Half</option>
              <option value={2}>Full</option>
            </select>
          </label>
          {block.type === 'text' ? (
            <label>
              Text
              <textarea
                value={block.text || ''}
                onChange={(event) => patch(index, { text: event.target.value })}
              />
            </label>
          ) : (
            <>
              <label>
                Source
                <select
                  value={block.source?.kind || ''}
                  onChange={(event) => {
                    const kind = event.target.value;
                    if (!kind) return;
                    patch(index, {
                      source: {
                        kind,
                        ...(kind === 'CollectionRecord' && collections[0]
                          ? { collection_id: collections[0].id }
                          : {}),
                      },
                    });
                  }}
                >
                  <option value="" disabled>
                    Choose record type
                  </option>
                  {sourceKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>
              {block.source?.kind === 'CollectionRecord' && (
                <label>
                  Collection
                  <select
                    value={block.source.collection_id || ''}
                    onChange={(event) =>
                      patch(index, {
                        source: { ...block.source, collection_id: event.target.value },
                      })
                    }
                  >
                    <option value="">Choose collection</option>
                    {block.source.collection_id &&
                      !collections.some(
                        (collection) => collection.id === block.source.collection_id,
                      ) && <option value={block.source.collection_id}>Current collection</option>}
                    {collections.map((collection) => (
                      <option key={collection.id} value={collection.id}>
                        {collection.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(block.type === 'board' || block.type === 'chart') && (
                <label>
                  Group by
                  <input
                    value={block.group_by || ''}
                    placeholder="data.status"
                    onChange={(event) => patch(index, { group_by: event.target.value })}
                  />
                </label>
              )}
              {block.type === 'calendar' && (
                <label>
                  Date field
                  <input
                    value={block.date_field || ''}
                    placeholder="data.due_date"
                    onChange={(event) => patch(index, { date_field: event.target.value })}
                  />
                </label>
              )}
              {['cards', 'chart'].includes(block.type) && (
                <>
                  <label>
                    Aggregation
                    <select
                      value={block.aggregation || 'count'}
                      onChange={(event) => patch(index, { aggregation: event.target.value })}
                    >
                      <option value="count">Count</option>
                      <option value="sum">Sum</option>
                      <option value="avg">Average</option>
                    </select>
                  </label>
                  {block.aggregation && block.aggregation !== 'count' && (
                    <label>
                      Value field
                      <input
                        value={block.value_field || ''}
                        placeholder="data.value"
                        onChange={(event) => patch(index, { value_field: event.target.value })}
                      />
                    </label>
                  )}
                </>
              )}
              {block.type === 'chart' && (
                <label>
                  Chart type
                  <select
                    value={block.chart_type || 'bar'}
                    onChange={(event) => patch(index, { chart_type: event.target.value })}
                  >
                    <option value="bar">Bar</option>
                    <option value="line">Line</option>
                  </select>
                </label>
              )}
              <small>Advanced JSON retains all filters, formulas, columns and source scopes.</small>
            </>
          )}
        </div>
      ))}
      <div className="layout-editor-add">
        <select
          aria-label="Block type"
          value={type}
          onChange={(event) => setType(event.target.value)}
        >
          {COMPONENTS.map((kind) => (
            <option key={kind} value={kind}>
              {names[kind]}
            </option>
          ))}
        </select>
        <button
          className="cancel"
          type="button"
          disabled={!layout || layout.length >= 12}
          onClick={() => setLayout([...layout, makeBlock(type, layout)])}
        >
          Add block
        </button>
      </div>
      <button
        className="ghost-button"
        type="button"
        aria-expanded={advanced || !layout}
        onClick={() => setAdvanced((previous) => !previous)}
      >
        Advanced JSON
      </button>
      {(advanced || !layout) && (
        <label>
          Layout JSON
          <textarea
            aria-label="Layout JSON"
            className="layout-json"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            spellCheck={false}
            rows={12}
          />
        </label>
      )}
      {!layout && <p className="form-error">Fix the JSON array to use the block editor.</p>}
    </fieldset>
  );
}
