import { readFile } from 'node:fs/promises';

const root = new URL('../lifeos/ui/', import.meta.url);

// Order is a contract until compatibility rules are migrated to scoped modules.
export const styleSources = Object.freeze([
  "shared/styles/tokens/palette.css",
  "shared/styles/tokens/theme.css",
  "shared/styles/tokens/spacing.css",
  "shared/styles/tokens/typography.css",
  "shared/styles/tokens/elevation.css",
  "shared/styles/tokens/layout.css",
  "shared/styles/foundation.css",
  "shared/ui/controls.css",
  "shared/ui/planning.css",
  "app/layout/shell-base.css",
  "pages/overview/overview-base.css",
  "entities/task/task-row.css",
  "pages/calendar/calendar-base.css",
  "shared/ui/feedback.css",
  "features/record-editor/dialog-base.css",
  "shared/styles/compatibility/base-responsive.css",
  "shared/styles/record-views.css",
  "shared/styles/compatibility/product-refinement.css",
  "shared/styles/compatibility/subject-project.css",
  "shared/styles/compatibility/task-planner.css",
  "shared/styles/compatibility/workspace-layout.css",
  "shared/styles/compatibility/accent-overview.css",
  "features/task-editor/TaskEditor.css",
  "pages/study/StudyAccordion.css",
  "pages/habits/habits.css",
  "pages/week/WeekPage.css",
  "entities/task/task-experience.css",
  "pages/inbox/inbox.css",
  "widgets/record-views/task-sections.css",
  "entities/task/completion-feedback.css",
  "features/workspace-navigation/navigation.css",
  "features/dynamic-workspace/dashboard.css",
  "pages/areas/area-experience.css",
  "app/layout/mobile-experience.css",
  "app/layout/visual-cohesion.css",
  "features/task-editor/inline-task.css",
  "pages/week/planning-workspace.css",
  "features/workspace-search/command-palette.css",
  "features/dynamic-workspace/builder.css",
  "features/task-editor/mobile-task-experience.css",
  "features/task-editor/desktop-task-experience.css",
  "shared/ui/composer.css",
  "app/layout/workspace-style.css"
]);

export async function readLifeOSStyles() {
  return (await Promise.all(styleSources.map((path) => readFile(new URL(path, root), 'utf8')))).join('\n');
}
