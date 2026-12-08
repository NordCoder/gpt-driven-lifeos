import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AnimatedDisclosure } from '../../shared/ui/AnimatedDisclosure.jsx';
import { TaskRow } from '../../entities/task/TaskRow.jsx';
import { buildTaskTree, taskSortComparator } from '../../entities/task/tree.mjs';

export function TaskTree({
  rows,
  folded,
  onToggle,
  onOpen,
  onComplete,
  onAddSubtask,
  wrapRoot,
  rootActions,
  sort = 'manual',
}) {
  const { byParent, roots, unrooted } = buildTaskTree(rows, taskSortComparator(sort));
  const rowProps = { onOpen, onComplete, onAddSubtask };
  const visibleIds = new Set(rows.map((row) => row.id));

  function render(branch, ancestors = new Set()) {
    return branch
      .filter((row) => !ancestors.has(row.id))
      .map((row) => {
        const children = byParent.get(row.id) || [];
        const isFolded = Boolean(folded[row.id]);
        const node = (
          <div className="task-tree" key={row.id}>
            <div className="task-tree-line">
              <button
                className={'task-tree-toggle' + (!children.length ? ' empty' : '')}
                aria-label={`${isFolded ? 'Expand' : 'Collapse'} subtasks of ${row.title}`}
                aria-expanded={children.length ? !isFolded : undefined}
                aria-hidden={!children.length || undefined}
                disabled={!children.length}
                tabIndex={children.length ? 0 : -1}
                onClick={() => onToggle(row.id)}
              >
                <ChevronRight
                  size={14}
                  className={isFolded ? '' : 'is-expanded'}
                  aria-hidden="true"
                />
              </button>
              <TaskRow
                record={row}
                {...rowProps}
                extraActions={ancestors.size ? undefined : rootActions?.(row)}
              />
            </div>
            {!ancestors.size && row.data?.parent_id && !visibleIds.has(row.data.parent_id) && (
              <p className="planning-caption">Parent task is not in this view.</p>
            )}
            {children.length > 0 && (
              <AnimatedDisclosure open={!isFolded} className="task-tree-children">
                {render(children, new Set([...ancestors, row.id]))}
              </AnimatedDisclosure>
            )}
          </div>
        );
        return ancestors.size || !wrapRoot ? node : wrapRoot(row, node);
      });
  }

  return (
    <>
      {render(roots)}
      {unrooted.length > 0 && (
        <p className="planning-caption" role="status">
          Some parent links form a cycle. Tasks remain available; edit Parent task to repair them.
        </p>
      )}
      {unrooted.map((row) => (
        <div className="task-tree-line" key={row.id}>
          <TaskRow record={row} {...rowProps} />
        </div>
      ))}
    </>
  );
}
