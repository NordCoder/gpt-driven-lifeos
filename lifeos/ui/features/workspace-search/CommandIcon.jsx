import React from 'react';
import {
  CalendarPlus,
  Circle,
  CircleCheck,
  CirclePlus,
  FilePlus2,
  FileText,
  FolderPlus,
  Link2,
  ListFilter,
} from 'lucide-react';
import { supportsAppearance } from '../../../domain/appearance.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { Icon } from '../../shared/ui/Icon.jsx';
import { RecordAppearance } from '../../shared/ui/RecordAppearance.jsx';
import { recordIcon } from '../workspace-navigation/catalog.mjs';

const creation = {
  Task: CirclePlus,
  JournalEntry: FilePlus2,
  Event: CalendarPlus,
  Project: FolderPlus,
};

const destinations = {
  Event: 'calendar',
  Goal: 'goals',
  Capture: 'inbox',
  Income: 'finance',
  Expense: 'finance',
  FinancePlan: 'finance',
  Routine: 'habits',
  DailyPlan: 'today',
  WeeklyPlan: 'week',
  CollectionRecord: 'collections',
  IntegrationState: 'integrations',
  IntegrationOperation: 'integrations',
  AutomationRun: 'automations',
};

export function CommandIcon({ entry }) {
  const { record, icon, kind } = entry;
  if (supportsAppearance(record?.kind)) {
    return <RecordAppearance record={record} fallback={recordIcon(record)} />;
  }
  const name = icon || destinations[record?.kind];
  if (name) return <Icon name={name} />;
  let Glyph = FileText;
  if (kind) Glyph = creation[kind] ?? FilePlus2;
  else if (entry.filter) Glyph = ListFilter;
  else if (record?.kind === 'Task') Glyph = isTaskDone(record) ? CircleCheck : Circle;
  else if (record?.kind === 'ExternalReference') Glyph = Link2;
  return <Glyph size={18} strokeWidth={1.8} aria-hidden="true" />;
}
