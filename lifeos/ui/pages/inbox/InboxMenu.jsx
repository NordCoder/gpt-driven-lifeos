import React from 'react';
import { ArrowDownUp, RefreshCw } from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { TASK_SORT_OPTIONS, taskSortLabel } from '../../features/task-sections/sort-options.mjs';

export function InboxMenu({ sort, onSortChange, sortDisabled, refreshing, onRefresh }) {
  return (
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
          nativeGroup: 'Workspace',
          onSelect: onRefresh,
        },
      ]}
    />
  );
}
