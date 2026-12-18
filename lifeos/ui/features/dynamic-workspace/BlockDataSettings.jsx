import { ChoiceParameter, NativeParameter } from '../record-editor/Parameters.jsx';
import { ListChecks, Hash, Search, Type } from 'lucide-react';
import React from 'react';
import { fieldOptions } from './builder-model.mjs';
import { FormulaSettings } from './FormulaSettings.jsx';

const operations = [
  'eq',
  'neq',
  'contains',
  'gte',
  'lte',
  'empty',
  'not_empty',
  'today',
  'this_week',
  'this_month',
  'before_today',
  'week_start',
];
const takesValue = (op) => ['eq', 'neq', 'contains', 'gte', 'lte'].includes(op);
const formats = ['plain', 'badge', 'percent', 'progress', 'money'];

export function FieldChoice({ label, value, options, onChange, optional = false }) {
  return (
    <ChoiceParameter icon={ListChecks} label={label}>
      <select
        aria-label={label}
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled={!optional}>
          {optional ? 'None' : 'Choose field'}
        </option>
        {value && !options.some((option) => option.value === value) && (
          <option value={value}>{value} (current)</option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </ChoiceParameter>
  );
}

function Scope({ label, value, records, onChange }) {
  return (
    <ChoiceParameter icon={ListChecks} label={label}>
      <select
        aria-label={label}
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All</option>
        {value && !records.some((record) => record.id === value) && (
          <option value={value}>Current (unavailable)</option>
        )}
        {records.map((record) => (
          <option key={record.id} value={record.id}>
            {record.title}
          </option>
        ))}
      </select>
    </ChoiceParameter>
  );
}

function FilterValue({ filter, onChange, index }) {
  const value = filter.value;
  const type =
    value === null
      ? 'null'
      : typeof value === 'boolean'
        ? 'boolean'
        : typeof value === 'number'
          ? 'number'
          : 'text';
  return (
    <>
      <ChoiceParameter icon={ListChecks} label="Value type">
        <select
          aria-label={'Filter ' + (index + 1) + ' value type'}
          value={type}
          onChange={(event) => {
            const defaults = { text: '', number: 0, boolean: false, null: null };
            onChange(defaults[event.target.value]);
          }}
        >
          <option value="text">Text</option>
          <option value="number">Number</option>
          <option value="boolean">Boolean</option>
          <option value="null">Null</option>
        </select>
      </ChoiceParameter>
      {type === 'boolean' ? (
        <ChoiceParameter icon={ListChecks} label="Value">
          <select
            aria-label={'Filter ' + (index + 1) + ' value'}
            value={String(value)}
            onChange={(event) => onChange(event.target.value === 'true')}
          >
            <option value="true">True</option>
            <option value="false">False</option>
          </select>
        </ChoiceParameter>
      ) : (
        type !== 'null' && (
          <NativeParameter icon={Hash} label="Value" value={value ?? ''}>
            <input
              aria-label={'Filter ' + (index + 1) + ' value'}
              type={type === 'number' ? 'number' : 'text'}
              value={value ?? ''}
              maxLength={300}
              onChange={(event) =>
                onChange(type === 'number' ? Number(event.target.value) : event.target.value)
              }
            />
          </NativeParameter>
        )
      )}
    </>
  );
}

export function BlockDataSettings({ block, schema, catalog, onChange }) {
  const source = block.source || {};
  const options = fieldOptions(block, schema, catalog);
  const filters = block.filters || [];
  const columns = block.columns || [];
  const scope = (key, value) => {
    const next = { ...source };
    if (value) next[key] = value;
    else delete next[key];
    onChange({ source: next });
  };
  const changeFilter = (index, patch) =>
    onChange({
      filters: filters.map((filter, i) => (i === index ? { ...filter, ...patch } : filter)),
    });
  const changeColumn = (index, patch) =>
    onChange({
      columns: columns.map((column, i) => (i === index ? { ...column, ...patch } : column)),
    });
  return (
    <>
      <details className="builder-settings-group" open>
        <summary>Source scope</summary>
        {source.kind === 'Task' && (
          <ChoiceParameter icon={ListChecks} label="Plan">
            <select
              aria-label="Plan scope"
              value={source.plan_scope || ''}
              onChange={(event) => {
                if (event.target.value) {
                  if (
                    Object.keys(source).some((key) => !['kind', 'plan_scope'].includes(key)) &&
                    !window.confirm(
                      'Plan scope replaces area, project and search constraints. Continue?',
                    )
                  )
                    return;
                  onChange({ source: { kind: 'Task', plan_scope: event.target.value } });
                } else scope('plan_scope', '');
              }}
            >
              <option value="">No plan restriction</option>
              <option value="daily">Daily plan</option>
              <option value="weekly">Weekly plan</option>
            </select>
          </ChoiceParameter>
        )}
        {!source.plan_scope && (
          <>
            <Scope
              label="Source area"
              value={source.area_id}
              records={catalog?.Area || []}
              onChange={(value) => scope('area_id', value)}
            />
            <Scope
              label="Source project"
              value={source.project_id}
              records={catalog?.Project || []}
              onChange={(value) => scope('project_id', value)}
            />
            <NativeParameter icon={Search} label="Source search" value={source.query || ''}>
              <input
                aria-label="Source search"
                maxLength={300}
                value={source.query || ''}
                onChange={(event) => scope('query', event.target.value)}
              />
            </NativeParameter>
          </>
        )}
      </details>
      <FormulaSettings block={block} options={options} onChange={onChange} />
      <details className="builder-settings-group" open={filters.length > 0 || undefined}>
        <summary>Filters ({filters.length})</summary>
        {filters.map((filter, index) => (
          <div className="builder-setting-row" key={index}>
            <FieldChoice
              label={'Filter ' + (index + 1) + ' field'}
              value={filter.field}
              options={options}
              onChange={(value) => changeFilter(index, { field: value })}
            />
            <ChoiceParameter icon={ListChecks} label="Operator">
              <select
                aria-label={'Filter ' + (index + 1) + ' operator'}
                value={filter.op}
                onChange={(event) => {
                  const op = event.target.value;
                  const next = {
                    field: filter.field,
                    op,
                    ...(takesValue(op) ? { value: takesValue(filter.op) ? filter.value : '' } : {}),
                  };
                  onChange({ filters: filters.map((item, i) => (i === index ? next : item)) });
                }}
              >
                {operations.map((op) => (
                  <option key={op} value={op}>
                    {op.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </ChoiceParameter>
            {takesValue(filter.op) && (
              <FilterValue
                filter={filter}
                index={index}
                onChange={(value) => changeFilter(index, { value })}
              />
            )}
            <button
              type="button"
              className="ghost-button"
              aria-label={'Remove filter ' + (index + 1)}
              onClick={() => onChange({ filters: filters.filter((_, i) => i !== index) })}
            >
              Remove filter
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ghost-button"
          disabled={filters.length >= 12}
          onClick={() =>
            onChange({ filters: [...filters, { field: 'title', op: 'contains', value: '' }] })
          }
        >
          + Filter
        </button>
      </details>
      <details className="builder-settings-group" open={Boolean(block.sort) || undefined}>
        <summary>Sort</summary>
        <FieldChoice
          label="Sort field"
          value={block.sort?.field}
          options={options}
          optional
          onChange={(field) =>
            onChange({
              sort: field ? { field, direction: block.sort?.direction || 'asc' } : undefined,
            })
          }
        />
        {block.sort && (
          <ChoiceParameter icon={ListChecks} label="Direction">
            <select
              aria-label="Sort direction"
              value={block.sort.direction}
              onChange={(event) =>
                onChange({ sort: { ...block.sort, direction: event.target.value } })
              }
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </ChoiceParameter>
        )}
      </details>
      {block.type === 'table' && (
        <details className="builder-settings-group" open>
          <summary>Columns ({columns.length || 1})</summary>
          {!columns.length && <small>Default: Name. Add columns to customize the table.</small>}
          {columns.map((column, index) => (
            <div className="builder-setting-row" key={index}>
              <FieldChoice
                label={'Column ' + (index + 1) + ' field'}
                value={column.field}
                options={options.filter(
                  (option) =>
                    option.value === column.field ||
                    !columns.some((item) => item.field === option.value),
                )}
                onChange={(value) => changeColumn(index, { field: value })}
              />
              <NativeParameter icon={Type} label="Column label" value={column.label || ''}>
                <input
                  aria-label={'Column ' + (index + 1) + ' label'}
                  maxLength={100}
                  value={column.label || ''}
                  onChange={(event) =>
                    changeColumn(index, { label: event.target.value || undefined })
                  }
                />
              </NativeParameter>
              <ChoiceParameter icon={ListChecks} label="Format">
                <select
                  aria-label={'Column ' + (index + 1) + ' format'}
                  value={column.format || 'plain'}
                  onChange={(event) => changeColumn(index, { format: event.target.value })}
                >
                  {formats.map((format) => (
                    <option key={format} value={format}>
                      {format}
                    </option>
                  ))}
                </select>
              </ChoiceParameter>
              <button
                type="button"
                className="ghost-button"
                aria-label={'Remove column ' + (index + 1)}
                onClick={() => onChange({ columns: columns.filter((_, i) => i !== index) })}
              >
                Remove column
              </button>
            </div>
          ))}
          <button
            type="button"
            className="ghost-button"
            disabled={
              columns.length >= 41 ||
              !options.some((option) => !columns.some((column) => column.field === option.value))
            }
            onClick={() => {
              const option = options.find(
                (item) => !columns.some((column) => column.field === item.value),
              );
              if (option)
                onChange({ columns: [...columns, { field: option.value, label: option.label }] });
            }}
          >
            + Column
          </button>
        </details>
      )}
    </>
  );
}
