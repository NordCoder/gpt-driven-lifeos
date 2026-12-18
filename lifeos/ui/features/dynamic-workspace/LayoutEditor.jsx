import { ChoiceParameter, NativeParameter } from '../record-editor/Parameters.jsx';
import { ListChecks, Coins, Type } from 'lucide-react';
import React, { useState } from 'react';
import { COMPONENTS } from '../../config.mjs';
import { PRESETS, presetLayout } from '../../presets.mjs';
import { names, makeBlock, parseDraft, validateDraft, fieldOptions } from './builder-model.mjs';
import { BuilderCanvas } from './BuilderCanvas.jsx';
import { BuilderPreview } from './BuilderPreview.jsx';
import { LayoutHistory } from './LayoutHistory.jsx';
import { BlockDataSettings, FieldChoice } from './BlockDataSettings.jsx';

export { makeBlock } from './builder-model.mjs';

export function LayoutEditor({ value, onChange, kinds, schema, catalog, disabled, recordId }) {
  const [selectedKey, setSelectedKey] = useState(null);
  const [preview, setPreview] = useState(false);
  const [type, setType] = useState('list');
  const [template, setTemplate] = useState('projects');
  const [currency, setCurrency] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const layout = parseDraft(value);
  const checked = validateDraft(value, kinds);
  const selected = layout?.find((block) => block.key === selectedKey) || layout?.[0];
  const setLayout = (next) => onChange(JSON.stringify(next, null, 2));
  const patch = (index, fields) =>
    setLayout(layout.map((block, i) => (i === index ? { ...block, ...fields } : block)));
  const collections = catalog?.Collection || [];
  const sourceKinds = kinds.filter((kind) => kind !== 'WorkspacePage');
  return (
    <fieldset className="layout-editor" disabled={disabled}>
      <legend>Page layout</legend>
      <div className="builder-toolbar">
        <span>{layout?.length ?? '—'} / 12 blocks</span>
        <button
          type="button"
          className="ghost-button"
          aria-pressed={!preview}
          onClick={() => setPreview(false)}
        >
          Design
        </button>
        <button
          type="button"
          className="ghost-button"
          aria-pressed={preview}
          onClick={() => setPreview(true)}
        >
          Preview
        </button>
      </div>
      {preview ? (
        <BuilderPreview value={value} kinds={kinds} />
      ) : (
        <>
          <div className="layout-editor-template">
            <ChoiceParameter icon={ListChecks} label="Template">
              <select value={template} onChange={(event) => setTemplate(event.target.value)}>
                {Object.entries(PRESETS)
                  .filter(([key]) => key !== 'week' && key !== 'today')
                  .map(([key, preset]) => (
                    <option key={key} value={key}>
                      {preset.title}
                    </option>
                  ))}
              </select>
            </ChoiceParameter>
            {template === 'finance' && (
              <NativeParameter icon={Coins} label="Currency" value={currency}>
                <input
                  maxLength={3}
                  placeholder="RUB"
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value.toUpperCase())}
                />
              </NativeParameter>
            )}
            {template === 'study' && (
              <ChoiceParameter icon={ListChecks} label="Collection">
                <select
                  value={collectionId}
                  onChange={(event) => setCollectionId(event.target.value)}
                >
                  <option value="">Choose collection</option>
                  {collections.map((collection) => (
                    <option key={collection.id} value={collection.id}>
                      {collection.title}
                    </option>
                  ))}
                </select>
              </ChoiceParameter>
            )}
            <button
              type="button"
              className="cancel"
              disabled={!layout}
              onClick={() => {
                if (layout.length && !window.confirm('Replace all blocks with this template?'))
                  return;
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
          {layout && (
            <div className="builder-workspace">
              <div className="builder-library">
                <h3>Blocks</h3>
                {COMPONENTS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className="ghost-button"
                    disabled={layout.length >= 12}
                    onClick={() => {
                      const block = makeBlock(kind, layout);
                      setLayout([...layout, block]);
                      setSelectedKey(block.key);
                    }}
                  >
                    + {names[kind]}
                  </button>
                ))}
              </div>
              <BuilderCanvas
                layout={layout}
                selected={selected?.key}
                disabled={disabled}
                onSelect={setSelectedKey}
                onChange={setLayout}
              />
              <div className="builder-inspector">
                <h3>Block settings</h3>
                {layout.map(
                  (block, index) =>
                    block.key === selected?.key && (
                      <div className="layout-editor-block" key={block.key}>
                        <NativeParameter icon={Type} label="Block title" value={block.title || ''}>
                          <input
                            maxLength={100}
                            value={block.title || ''}
                            onChange={(event) => patch(index, { title: event.target.value })}
                          />
                        </NativeParameter>
                        <ChoiceParameter icon={ListChecks} label="Width">
                          <select
                            aria-label="Width"
                            value={block.span || 2}
                            onChange={(event) => patch(index, { span: Number(event.target.value) })}
                          >
                            <option value={1}>Half</option>
                            <option value={2}>Full</option>
                          </select>
                        </ChoiceParameter>
                        {block.type === 'text' ? (
                          <label>
                            Text
                            <textarea
                              aria-label="Text"
                              maxLength={4000}
                              value={block.text || ''}
                              onChange={(event) => patch(index, { text: event.target.value })}
                            />
                          </label>
                        ) : (
                          <>
                            <ChoiceParameter icon={ListChecks} label="Source">
                              <select
                                aria-label="Source"
                                value={block.source?.kind || ''}
                                onChange={(event) => {
                                  const kind = event.target.value;
                                  if (!kind) return;
                                  patch(index, {
                                    source: {
                                      kind,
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
                            </ChoiceParameter>
                            {block.source?.kind === 'CollectionRecord' && (
                              <ChoiceParameter icon={ListChecks} label="Collection">
                                <select
                                  aria-label="Block collection"
                                  value={block.source.collection_id || ''}
                                  onChange={(event) =>
                                    patch(index, {
                                      source: {
                                        ...block.source,
                                        collection_id: event.target.value,
                                      },
                                    })
                                  }
                                >
                                  <option value="">Choose collection</option>
                                  {block.source.collection_id &&
                                    !collections.some(
                                      (collection) => collection.id === block.source.collection_id,
                                    ) && (
                                      <option value={block.source.collection_id}>
                                        Current collection
                                      </option>
                                    )}
                                  {collections.map((collection) => (
                                    <option key={collection.id} value={collection.id}>
                                      {collection.title}
                                    </option>
                                  ))}
                                </select>
                              </ChoiceParameter>
                            )}
                            {(block.type === 'board' || block.type === 'chart') && (
                              <FieldChoice
                                label="Group by"
                                value={block.group_by}
                                options={fieldOptions(block, schema, catalog)}
                                optional={block.type === 'chart'}
                                onChange={(value) => patch(index, { group_by: value || undefined })}
                              />
                            )}
                            {['calendar', 'chart'].includes(block.type) && (
                              <FieldChoice
                                label="Date field"
                                value={block.date_field}
                                options={fieldOptions(block, schema, catalog)}
                                optional={block.type === 'chart'}
                                onChange={(value) =>
                                  patch(index, { date_field: value || undefined })
                                }
                              />
                            )}
                            {['cards', 'chart'].includes(block.type) && (
                              <>
                                <ChoiceParameter icon={ListChecks} label="Aggregation">
                                  <select
                                    aria-label="Aggregation"
                                    value={block.aggregation || 'count'}
                                    onChange={(event) =>
                                      patch(index, { aggregation: event.target.value })
                                    }
                                  >
                                    <option value="count">Count</option>
                                    <option value="sum">Sum</option>
                                    <option value="avg">Average</option>
                                  </select>
                                </ChoiceParameter>
                                {block.aggregation && block.aggregation !== 'count' && (
                                  <FieldChoice
                                    label="Value field"
                                    value={block.value_field}
                                    options={fieldOptions(block, schema, catalog)}
                                    onChange={(value) => patch(index, { value_field: value })}
                                  />
                                )}
                              </>
                            )}
                            {block.type === 'chart' && (
                              <ChoiceParameter icon={ListChecks} label="Chart type">
                                <select
                                  aria-label="Chart type"
                                  value={block.chart_type || 'bar'}
                                  onChange={(event) =>
                                    patch(index, { chart_type: event.target.value })
                                  }
                                >
                                  <option value="bar">Bar</option>
                                  <option value="line">Line</option>
                                </select>
                              </ChoiceParameter>
                            )}
                            <BlockDataSettings
                              block={block}
                              schema={schema}
                              catalog={catalog}
                              onChange={(fields) => patch(index, fields)}
                            />
                            <small>Advanced settings are also available in JSON.</small>
                          </>
                        )}
                      </div>
                    ),
                )}
              </div>
            </div>
          )}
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
              onClick={() => {
                const block = makeBlock(type, layout);
                setLayout([...layout, block]);
                setSelectedKey(block.key);
              }}
            >
              Add block
            </button>
          </div>
        </>
      )}
      {recordId && (
        <LayoutHistory recordId={recordId} kinds={kinds} onApply={setLayout} disabled={disabled} />
      )}
      {checked.error && (
        <p className="form-error" role="status">
          {checked.error}
        </p>
      )}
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
