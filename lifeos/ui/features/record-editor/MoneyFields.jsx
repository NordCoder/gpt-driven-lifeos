import React from 'react';
import { minorToMajorInput } from '../../config.mjs';
import { planLabels } from '../../shared/config/record-labels.mjs';
import { isMonthly } from '../../../domain/finance.mjs';
import { RecordField } from './RecordField.jsx';

export const primaryMoneyFields = new Set([
  'plan_type',
  'amount_minor',
  'currency',
  'date',
  'closed',
  'recurrence',
]);

export function MoneyFields({
  definition,
  initial,
  data,
  setField,
  editing,
  phrase,
  setPhrase,
  issue,
}) {
  const plan = definition.plan_type;
  const monthly = isMonthly(data.plan_type);
  const dateLabel = plan ? (monthly ? 'First payment date' : 'Due date (optional)') : 'Date';
  return (
    <div className="editor-fields money-fields">
      {plan && (
        <label className="field-label">
          Type
          <select
            aria-label="Type"
            value={data.plan_type || ''}
            onChange={(event) => setField('plan_type', event.target.value)}
          >
            {!data.plan_type && <option value="">Select type</option>}
            {plan.options.map((value) => (
              <option key={value} value={value}>
                {planLabels[value]}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field-label money-amount">
        Amount
        <input
          inputMode="decimal"
          value={
            typeof data.amount_minor === 'string'
              ? data.amount_minor
              : minorToMajorInput(data.amount_minor, initial.currency)
          }
          onChange={(event) => setField('amount_minor', event.target.value)}
        />
      </label>
      <label className="field-label money-currency">
        Currency
        <input
          value={data.currency || ''}
          autoCapitalize="characters"
          maxLength={3}
          onChange={(event) => setField('currency', event.target.value.toUpperCase())}
        />
      </label>
      <RecordField
        name="date"
        definition={{ ...definition.date, label: dateLabel }}
        value={data.date}
        onChange={(value) => setField('date', value)}
      />
      {monthly && (
        <label className="field-label">
          Repeat
          <input
            value={phrase ?? ''}
            onChange={(event) => setPhrase(event.target.value || null)}
            placeholder="Every month"
          />
        </label>
      )}
      {issue && <small>{issue}</small>}
      {plan && editing && (
        <RecordField
          name="closed"
          definition={{ ...definition.closed, label: monthly ? 'Stopped' : 'Settled' }}
          value={data.closed}
          onChange={(value) => setField('closed', value)}
        />
      )}
    </div>
  );
}
