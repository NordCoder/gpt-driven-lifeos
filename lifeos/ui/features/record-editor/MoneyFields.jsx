import React from 'react';
import {
  CalendarDays,
  Coins,
  DollarSign,
  Repeat2,
  Tag,
  ArrowLeftRight,
  NotebookText,
} from 'lucide-react';
import { minorToMajorInput } from '../../config.mjs';
import { planLabels } from '../../shared/config/record-labels.mjs';
import { isMonthly } from '../../../domain/finance.mjs';
import { recurrenceLabel } from '../../entities/task/recurrence-label.mjs';
import { shortDateLabel } from '../../shared/lib/planning-dates.mjs';
import { RecordField } from './RecordField.jsx';
import { Parameters, ChoiceList } from './Parameters.jsx';

export const primaryMoneyFields = new Set([
  'plan_type',
  'amount_minor',
  'currency',
  'date',
  'closed',
  'recurrence',
  'category',
  'notes',
]);
const currencies = [
  'RUB',
  'USD',
  'EUR',
  'CNY',
  'GBP',
  'JPY',
  'KZT',
  'BYN',
  'TRY',
  'AED',
  'GEL',
].map((code) => [code, code]);
const repeats = [
  ['every day', 'Daily'],
  ['every week', 'Weekly'],
  ['every 2 weeks', 'Every 2 weeks'],
  ['every month', 'Monthly'],
  ['every 3 months', 'Quarterly'],
  ['every year', 'Yearly'],
];

function currencyParameter(currency, onChange) {
  return {
    label: 'Currency',
    icon: DollarSign,
    value: currency,
    render: (close) => (
      <>
        <ChoiceList
          options={currencies}
          value={currency}
          onSelect={(code) => {
            onChange(code);
            close();
          }}
        />
        <input
          aria-label="Currency"
          placeholder="Currency code"
          autoCapitalize="characters"
          maxLength={3}
          value={currency || ''}
          onFocus={(event) => event.target.select()}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
      </>
    ),
  };
}

export function BalanceFields({ data, setField, onSave }) {
  const value = String(data.value ?? '');
  return (
    <>
      <label className="field-label composer-title project-name-field">
        <input
          aria-label="Amount"
          placeholder="0.00"
          inputMode="decimal"
          enterKeyHint="done"
          value={value}
          onChange={(event) => setField('value', event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSave();
            }
          }}
        />
      </label>
      <div className="balance-tools">
        <button
          type="button"
          className="ghost-button"
          aria-label="Change sign"
          onClick={() =>
            setField('value', /^[-−]/.test(value) ? value.slice(1) : '-' + value.replace(/^\+/, ''))
          }
        >
          ±
        </button>
        <Parameters items={[currencyParameter(data.unit, (code) => setField('unit', code))]} />
      </div>
    </>
  );
}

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
  const recurring = isMonthly(data.plan_type);
  const dateLabel = plan ? (recurring ? 'First payment date' : 'Due date (optional)') : 'Date';
  const amount =
    typeof data.amount_minor === 'string'
      ? data.amount_minor
      : minorToMajorInput(data.amount_minor, initial.currency);
  const fields = [
    {
      label: 'Amount',
      icon: Coins,
      value: amount,
      render: () => (
        <input
          autoFocus
          aria-label="Amount"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(event) => setField('amount_minor', event.target.value)}
        />
      ),
    },
    currencyParameter(data.currency, (code) => setField('currency', code)),
    {
      label: dateLabel,
      icon: CalendarDays,
      value: data.date
        ? shortDateLabel(data.date) +
          (data.date.slice(0, 4) !== String(new Date().getFullYear())
            ? ' ' + data.date.slice(0, 4)
            : '')
        : '',
      render: () => (
        <input
          aria-label={dateLabel}
          type="date"
          value={data.date || ''}
          onChange={(event) => setField('date', event.target.value || null)}
        />
      ),
    },
  ];
  if (recurring)
    fields.push({
      label: 'Repeat',
      icon: Repeat2,
      value: recurrenceLabel(data.recurrence) || 'Monthly',
      render: (close) => (
        <>
          <ChoiceList
            options={repeats}
            value={phrase}
            onSelect={(text) => {
              setPhrase(text);
              close();
            }}
          />
          <input
            aria-label="Repeat"
            placeholder="Каждые 2 недели"
            value={phrase ?? ''}
            onChange={(event) => setPhrase(event.target.value || null)}
          />
        </>
      ),
    });
  if (plan)
    fields.push({
      label: 'Type',
      icon: ArrowLeftRight,
      value: planLabels[data.plan_type],
      render: (close) => (
        <ChoiceList
          options={plan.options.map((key) => [key, planLabels[key]])}
          value={data.plan_type}
          onSelect={(type) => {
            setField('plan_type', type);
            close();
          }}
        />
      ),
    });
  for (const [name, label, icon] of [
    ['category', 'Category', Tag],
    ['notes', 'Notes', NotebookText],
  ])
    fields.push({
      label,
      icon,
      value: data[name],
      render: () => (
        <RecordField
          name={name}
          definition={{ ...definition[name], label }}
          value={data[name]}
          onChange={(value) => setField(name, value)}
        />
      ),
    });
  return (
    <>
      <Parameters items={fields} />
      {issue && <small className="form-error">{issue}</small>}
      {plan && editing && (
        <RecordField
          name="closed"
          definition={{ ...definition.closed, label: recurring ? 'Stopped' : 'Settled' }}
          value={data.closed}
          onChange={(value) => setField('closed', value)}
        />
      )}
    </>
  );
}
