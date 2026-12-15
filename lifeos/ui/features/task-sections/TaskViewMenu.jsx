import React from 'react';
import { ArrowDownUp, FileText, ListFilter, Pencil, Plus, RefreshCw } from 'lucide-react';
import { ActionMenu } from '../../shared/ui/ActionMenu.jsx';
import { TASK_SORT_OPTIONS, taskSortLabel } from './sort-options.mjs';

export function TaskViewMenu({
  label,
  sort,
  onSortChange,
  sortDisabled,
  status,
  statusOptions,
  onStatusChange,
  favoriteActions = [],
  creationActions = [],
  savingFavorite = false,
  onEdit,
  editDisabled,
  onAddSubproject,
  onOpenNotes,
  onAddSection,
  sectionDisabled,
  refreshing,
  onRefresh,
}) {
  const statusLabel = statusOptions?.find((option) => option.value === status)?.label;
  return (
    <ActionMenu
      label={label}
      variant="system"
      busy={refreshing || savingFavorite}
      disabled={savingFavorite}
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
        ...(statusOptions
          ? [
              {
                label: 'Filter by status',
                detail: statusLabel,
                nativeGroup: 'Filter by status · ' + statusLabel,
                icon: ListFilter,
                disabled: sortDisabled,
                children: statusOptions.map(({ value, label }) => ({
                  label,
                  selected: status === value,
                  disabled: sortDisabled,
                  onSelect: () => onStatusChange(value),
                })),
              },
            ]
          : []),
        ...favoriteActions,
        ...creationActions,
        ...(onOpenNotes
          ? [
              {
                label: 'Notes',
                icon: FileText,
                nativeGroup: 'Workspace',
                onSelect: onOpenNotes,
              },
            ]
          : []),
        ...(onEdit
          ? [
              {
                label: 'Edit project',
                icon: Pencil,
                disabled: editDisabled,
                separatorBefore: true,
                nativeGroup: 'Workspace',
                onSelect: onEdit,
              },
            ]
          : []),
        ...(onAddSubproject
          ? [
              {
                label: 'Add subproject',
                icon: Plus,
                disabled: editDisabled,
                nativeGroup: 'Workspace',
                onSelect: onAddSubproject,
              },
            ]
          : []),
        ...(onAddSection
          ? [
              {
                label: 'Add section',
                icon: Plus,
                disabled: sectionDisabled,
                separatorBefore: !onEdit && !onAddSubproject,
                nativeGroup: 'Workspace',
                onSelect: onAddSection,
              },
            ]
          : []),
        {
          label: 'Refresh workspace',
          icon: RefreshCw,
          disabled: refreshing,
          separatorBefore: !onEdit && !onAddSection,
          nativeGroup: 'Workspace',
          onSelect: onRefresh,
        },
      ]}
    />
  );
}
