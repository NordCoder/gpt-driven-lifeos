import React, { useState } from 'react';
import { Check, Search } from 'lucide-react';

// Native desktop select remains unchanged; compact sheets use direct, searchable choices.
export function TaskChoiceSelect({ mobile, value, onValueChange, children, 'aria-label': label }) {
  const [query, setQuery] = useState('');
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
  const items = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map((child) => ({
      value: child.props.value,
      title: React.Children.toArray(child.props.children).join(''),
    }));
  const visible = items.filter((item) =>
    item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="mobile-task-choice">
      <div className="mobile-task-choice-search">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label={'Search ' + label.toLowerCase()}
          placeholder={'Search ' + label.toLowerCase()}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </div>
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
