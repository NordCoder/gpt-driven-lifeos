import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { SearchField } from '../../../shared/ui/SearchField.jsx';

// Native desktop select remains unchanged; compact sheets use direct, searchable choices.
export function TaskChoiceSelect({
  mobile,
  searchable = true,
  searchLabel,
  value,
  onValueChange,
  children,
  'aria-label': label,
}) {
  const [query, setQuery] = useState('');
  const items = useMemo(
    () =>
      mobile
        ? React.Children.toArray(children)
            .filter(React.isValidElement)
            .map((child) => ({
              value: child.props.value,
              title: React.Children.toArray(child.props.children).join(''),
            }))
        : [],
    [children, mobile],
  );
  if (!mobile)
    return (
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      >
        {children}
      </select>
    );
  const prompt = searchLabel || 'Search ' + label.toLowerCase();
  const needle = searchable ? query.trim().toLocaleLowerCase() : '';
  const visible = needle
    ? items.filter((item) => item.title.toLocaleLowerCase().includes(needle))
    : items;
  return (
    <div className="mobile-task-choice">
      {searchable && (
        <SearchField
          aria-label={prompt}
          placeholder={prompt}
          value={query}
          onChange={setQuery}
          onSubmit={(input) => input.blur()}
        />
      )}
      <div role="listbox" aria-label={label} className="mobile-task-choice-list">
        {visible.map((item) => (
          <button
            type="button"
            role="option"
            aria-selected={value === item.value}
            data-value={item.value}
            key={item.value}
            onClick={() => onValueChange(item.value)}
          >
            <span>{item.title}</span>
            {value === item.value && <Check size={18} aria-hidden="true" />}
          </button>
        ))}
        {!visible.length && <p className="planning-caption">No matches</p>}
      </div>
    </div>
  );
}
