import { ChoiceParameter, NativeParameter } from '../record-editor/Parameters.jsx';
import { ListChecks, Type } from 'lucide-react';
import React from 'react';
import { FORMULAS } from '../../config.mjs';
import { formulaInUse, nextFormula } from './formula-model.mjs';

function Operand({ label, value, options, onChange }) {
  const numeric = typeof value === 'number';
  return (
    <>
      <ChoiceParameter label={label + ' type'} icon={ListChecks}>
        <select
          aria-label={label + ' type'}
          value={numeric ? 'constant' : 'field'}
          onChange={(event) =>
            onChange(event.target.value === 'constant' ? 0 : options[0]?.value || 'title')
          }
        >
          <option value="constant">Number</option>
          <option value="field">Record field</option>
        </select>
      </ChoiceParameter>
      <ChoiceParameter icon={ListChecks} label={label}>
        {numeric ? (
          <input
            type="number"
            step="any"
            aria-label={label}
            value={value}
            onChange={(event) => {
              if (event.target.value !== '' && Number.isFinite(event.target.valueAsNumber))
                onChange(event.target.valueAsNumber);
            }}
          />
        ) : (
          <select
            aria-label={label}
            value={value || ''}
            onChange={(event) => onChange(event.target.value)}
          >
            {value && !options.some((option) => option.value === value) && (
              <option value={value}>{value} (unavailable)</option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </ChoiceParameter>
    </>
  );
}

export function FormulaSettings({ block, options, onChange }) {
  const formulas = block.formulas || [];
  const operands = options.filter((option) => !option.value.startsWith('calc.'));
  const patch = (key, fields) =>
    onChange({
      formulas: formulas.map((formula) =>
        formula.key === key ? { ...formula, ...fields } : formula,
      ),
    });
  return (
    <details className="builder-settings-group">
      <summary>Formulas ({formulas.length})</summary>
      <p className="planning-caption">
        Use a number or a record field. Missing values and division by zero return no value.
      </p>
      {formulas.map((formula, index) => {
        const label = 'Formula ' + (index + 1);
        const used = formulaInUse(block, formula.key);
        return (
          <div className="builder-setting-row" key={formula.key}>
            <NativeParameter icon={Type} label="Label" value={formula.label}>
              <input
                aria-label={label + ' label'}
                maxLength={100}
                value={formula.label}
                onChange={(event) => patch(formula.key, { label: event.target.value })}
              />
            </NativeParameter>
            <small>{formula.key}</small>
            <ChoiceParameter icon={ListChecks} label="Operation">
              <select
                aria-label={label + ' operation'}
                value={formula.op}
                onChange={(event) => patch(formula.key, { op: event.target.value })}
              >
                {FORMULAS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </ChoiceParameter>
            <Operand
              label={label + ' left'}
              value={formula.left}
              options={operands}
              onChange={(left) => patch(formula.key, { left })}
            />
            <Operand
              label={label + ' right'}
              value={formula.right}
              options={operands}
              onChange={(right) => patch(formula.key, { right })}
            />
            <button
              type="button"
              className="ghost-button"
              disabled={used}
              aria-label={'Remove formula ' + (index + 1)}
              onClick={() =>
                onChange({ formulas: formulas.filter((item) => item.key !== formula.key) })
              }
            >
              Remove formula
            </button>
            {used && (
              <small>
                Remove this formula from columns, filters or grouping before deleting it.
              </small>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="ghost-button"
        disabled={formulas.length >= 8}
        onClick={() => onChange({ formulas: [...formulas, nextFormula(formulas)] })}
      >
        + Formula
      </button>
    </details>
  );
}
