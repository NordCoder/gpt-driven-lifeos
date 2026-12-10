import React from 'react';
import { ArrowDownUp, Ellipsis, RefreshCw } from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { TASK_SORT_OPTIONS, taskSortLabel } from '../../features/task-sections/sort-options.mjs';

export function InboxMenu({ sort, onSortChange, sortDisabled, refreshing, onRefresh }) {
  return (
    <>
      <div className="inbox-native-menu">
        {refreshing ? <Spinner /> : <Ellipsis size={18} aria-hidden="true" />}
        <select
          aria-label="Inbox options"
          aria-busy={refreshing || undefined}
          value={sort}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'refresh') {
              if (!refreshing) onRefresh();
            } else if (!sortDisabled && TASK_SORT_OPTIONS.some((option) => option.value === value)) {
              onSortChange(value);
            }
          }}
        >
          <optgroup label="Sorting">
            {TASK_SORT_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value} disabled={sortDisabled}>
                {label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Workspace">
            <option value="refresh" disabled={refreshing}>
              Refresh workspace
            </option>
          </optgroup>
        </select>
      </div>
      <ActionMenu
        label="Inbox options"
        variant="system"
        busy={refreshing}
        actions={[
          {
            label: 'Sorting',
            detail: taskSortLabel(sort),
            icon: ArrowDownUp,
            disabled: sortDisabled,
            children: TASK_SORT_OPTIONS.map(({ value, label }) => ({
              label,
              selected: sort === value,
              disabled: sortDisabled,
              onSelect: () => onSortChange(value),
            })),
          },
          {
            label: 'Refresh workspace',
            icon: RefreshCw,
            disabled: refreshing,
            separatorBefore: true,
            onSelect: onRefresh,
          },
        ]}
      />
    </>
  );
}
