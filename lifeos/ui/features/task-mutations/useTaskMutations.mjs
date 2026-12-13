import { useEffect, useRef, useState } from 'react';
import { completionTargets } from './optimistic-exit.mjs';
import { completionUndoRequest } from './undo-request.mjs';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { nextRepeatDate } from '../../task-intent.mjs';
import { checkedScheduleAtDay } from '../../shared/lib/planning-dates.mjs';
import { repeatDates } from './model/repeat-dates.mjs';
import { inheritedActiveSection } from '../task-editor/model/task-scope.mjs';
import { completionExitDelay } from './completion-motion.mjs';

const UNKNOWN_NOTICE = 'The result is unknown. Retry the same request to check it.';

function completionRequest(record, sections, sectionLookupComplete) {
  if (isTaskDone(record)) {
    return {
      phase: 'complete',
      operation: record.data?.recurrence ? 'restore_tree' : 'update',
      args: {
        id: record.id,
        expected_revision: record.revision,
        mutation_key: mutationKey(),
        ...(record.data?.recurrence ? {} : { data: { status: 'todo', completed_at: null } }),
      },
      record,
    };
  }

  const next = record.data?.recurrence ? null : nextRepeatDate(record);
  if (record.data?.repeat && !next) return null;
  const {
    completed_at: _completedAt,
    routine_id: _routineId,
    routine_date: _routineDate,
    ...data
  } = record.data;
  const repeatArgs = next
    ? {
        kind: 'Task',
        title: record.title,
        mutation_key: 'repeat_' + record.id + '_' + record.revision,
        data: {
          ...data,
          status: 'todo',
          ...repeatDates(record.data, next),
          ...inheritedActiveSection(data, sections, sectionLookupComplete),
        },
        ...(record.area_id && { area_id: record.area_id }),
        ...(record.project_id && { project_id: record.project_id }),
      }
    : null;

  return {
    phase: repeatArgs ? 'repeat' : 'complete',
    repeatArgs,
    operation: 'complete_tree',
    args: {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: 'complete_' + record.id + '_' + record.revision,
    },
    record,
  };
}

function moveRequest(record, day) {
  const scheduledAt = checkedScheduleAtDay(day, record.data?.scheduled_at);
  if (day && !scheduledAt) return null;
  return {
    record,
    day,
    args: {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: mutationKey(),
      data: {
        scheduled_at: scheduledAt || null,
        scheduled_has_time: Boolean(day && record.data?.scheduled_has_time === true),
      },
    },
  };
}

/**
 * Own the in-memory mutation journals independently of pages and navigation.
 * A retry reuses the saved request, not the current editor state or revision.
 */
export function useTaskMutations({
  applyRecords,
  refresh,
  onNotice,
  taskRecords = [],
  sections = [],
  sectionLookupComplete = false,
}) {
  const finishing = useRef(new Set());
  const completionJournal = useRef(new Map());
  const moveJournal = useRef(new Map());
  const orderJournal = useRef(null);
  const [orderProjection, setOrderProjection] = useState(() => new Map());
  const [ordering, setOrdering] = useState(false);
  const [retries, setRetries] = useState(() => new Map());
  const [exits, setExits] = useState(() => new Map());
  const undoJournal = useRef(null);
  const [undo, setUndo] = useState(null);
  const [moves, setMoves] = useState(() => new Map());
  const [pendingTasks, setPendingTasks] = useState(() => new Set());
  const [completionPhases, setCompletionPhases] = useState(() => new Map());

  useEffect(() => {
    if (undo?.phase !== 'available') return;
    const timer = setTimeout(() => {
      if (undoJournal.current === undo) {
        undoJournal.current = null;
        setUndo(null);
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  function publishUndo(value) {
    undoJournal.current = value;
    setUndo(value);
  }

  async function undoCompletion() {
    const operation = undoJournal.current;
    if (!operation || operation.phase === 'saving') return;
    if (
      operation.ids.some(
        (id) =>
          finishing.current.has(id) ||
          [...completionJournal.current.values()].some(
            (pending) => !pending.blocked && pending.targets.some((target) => target.id === id),
          ) ||
          moveJournal.current.has(id) ||
          orderJournal.current?.ids.includes(id),
      )
    ) {
      onNotice('Finish pending task changes before undoing completion.');
      return;
    }
    publishUndo({ ...operation, phase: 'saving' });
    operation.ids.forEach((id) => finishing.current.add(id));
    setPendingTasks((previous) => new Set([...previous, ...operation.ids]));
    try {
      const result = await api(operation.op || 'restore_tree', operation.args);
      applyRecords(result.records || [result.record]);
      publishUndo(null);
      success(operation.op === 'restore' ? 'Task restored' : 'Completion undone', 2200);
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        publishUndo({ ...operation, phase: 'unknown' });
        onNotice('Undo not confirmed. Retry the original request.');
      } else {
        publishUndo(null);
        onNotice('Could not undo completion (' + (caught.code || 'error') + ').');
      }
      void refresh({ background: true });
    } finally {
      operation.ids.forEach(end);
    }
  }

  function setRetry(id, retry) {
    setRetries((previous) => {
      const next = new Map(previous);
      if (retry) next.set(id, retry);
      else next.delete(id);
      return next;
    });
  }

  function projectExit(targets, phase, archive = false) {
    setExits((previous) => {
      const next = new Map(previous);
      for (const target of targets) {
        if (phase) next.set(target.id, { revision: target.revision, phase });
        else next.delete(target.id);
      }
      return next;
    });
    setCompletionPhases((previous) => {
      const next = new Map(previous);
      for (const target of targets) {
        if (phase) next.set(target.id, archive ? 'archiving' : 'leaving');
        else next.delete(target.id);
      }
      return next;
    });
  }

  function begin(id) {
    if (undoJournal.current?.phase === 'available' && undoJournal.current.ids.includes(id)) {
      publishUndo(null);
    }
    finishing.current.add(id);
    setPendingTasks((previous) => new Set(previous).add(id));
    setRetry(id, null);
  }

  function end(id) {
    finishing.current.delete(id);
    setPendingTasks((previous) => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  }

  function success(message, duration) {
    onNotice(message, duration);
    void refresh({ background: true });
  }

  function undoPending(id) {
    const operation = undoJournal.current;
    return operation && operation.phase !== 'available' && operation.ids.includes(id);
  }

  function conflicts(ids) {
    return ids.some(
      (id) =>
        undoPending(id) ||
        orderJournal.current?.ids.includes(id) ||
        finishing.current.has(id) ||
        moveJournal.current.has(id) ||
        [...completionJournal.current.values()].some(
          (operation) => !operation.blocked && operation.targets.some((target) => target.id === id),
        ),
    );
  }

  async function runExit(operation) {
    const { record, targets } = operation;
    if (targets.some((target) => finishing.current.has(target.id))) return;
    const animated = !['update', 'restore_tree'].includes(operation.operation);
    targets.forEach((target) => begin(target.id));
    if (animated) projectExit(targets, 'leaving', operation.operation !== 'complete_tree');
    let timer;
    const animation = new Promise((resolve) => {
      const hide = () => {
        if (animated) projectExit(targets, 'hidden', operation.operation !== 'complete_tree');
        resolve();
      };
      const delay = animated ? completionExitDelay() : 0;
      if (delay) timer = setTimeout(hide, delay);
      else hide();
    });
    try {
      if (operation.phase === 'repeat') {
        const created = await api('create', operation.repeatArgs);
        applyRecords([created.record]);
        operation.phase = 'complete';
      }
      const result = await api(operation.operation, operation.args);
      await animation;
      applyRecords(result.records || [result.record]);
      completionJournal.current.delete(record.id);
      const undoRequest =
        operation.operation === 'archive'
          ? {
              op: 'restore',
              title: result.record.title,
              ids: [record.id],
              args: {
                id: record.id,
                expected_revision: result.record.revision,
                mutation_key: mutationKey(),
              },
            }
          : completionUndoRequest(operation, result);
      if (undoRequest && !['saving', 'unknown'].includes(undoJournal.current?.phase)) {
        publishUndo({ ...undoRequest, phase: 'available' });
      }
      const message = {
        archive: 'Task archived',
        restore: 'Task restored',
        update: 'Task reopened',
        restore_tree: 'Completion undone',
        complete_tree: 'Task completed',
      }[operation.operation];
      success(message, 2200);
    } catch (caught) {
      clearTimeout(timer);
      if (isUnknownOutcome(caught)) {
        onNotice(UNKNOWN_NOTICE);
        setRetry(record.id, { title: record.title, run: () => runExit(operation) });
      } else if (operation.repeatArgs && operation.phase === 'complete') {
        operation.blocked = true;
        onNotice(
          'The next occurrence was created, but completion failed. Review both tasks before continuing.',
        );
      } else {
        completionJournal.current.delete(record.id);
        onNotice(caught.code || 'Could not update task');
      }
      void refresh({ background: true });
    } finally {
      clearTimeout(timer);
      projectExit(targets, null);
      targets.forEach((target) => end(target.id));
    }
  }

  function complete(record) {
    const existing = completionJournal.current.get(record.id);
    if (existing?.blocked) {
      onNotice(
        'The recurring task changed after its next occurrence was created. Review both tasks before continuing.',
      );
      return;
    }
    if (existing) return;
    const operation = completionRequest(record, sections, sectionLookupComplete);
    if (!operation) {
      onNotice('Stored repeat rule is not supported. Edit Repeat to set a valid schedule.');
      return;
    }
    operation.targets =
      operation.operation === 'complete_tree' ? completionTargets(record, taskRecords) : [record];
    if (conflicts(operation.targets.map((target) => target.id))) return;
    completionJournal.current.set(record.id, operation);
    void runExit(operation);
  }

  function archiveTask(record) {
    if (conflicts([record.id])) return false;
    const operation = {
      operation: record.archived_at ? 'restore' : 'archive',
      phase: 'complete',
      record,
      targets: [record],
      args: { id: record.id, expected_revision: record.revision, mutation_key: mutationKey() },
    };
    completionJournal.current.set(record.id, operation);
    void runExit(operation);
    return true;
  }

  async function moveTaskDate(record, day) {
    if (
      undoPending(record.id) ||
      orderJournal.current?.ids.includes(record.id) ||
      finishing.current.has(record.id) ||
      [...completionJournal.current.values()].some(
        (operation) =>
          !operation.blocked && operation.targets.some((target) => target.id === record.id),
      )
    )
      return 'skipped';
    let operation = moveJournal.current.get(record.id);
    if (operation && operation.day !== day) {
      onNotice('Finish checking the previous move before scheduling another day.');
      return 'skipped';
    }
    if (!operation) {
      operation = moveRequest(record, day);
      if (!operation) {
        onNotice(
          'This local time is unavailable on the destination day. Edit the scheduled time first.',
        );
        return 'rejected';
      }
      moveJournal.current.set(record.id, operation);
    }

    begin(record.id);
    const projection = {
      revision: operation.record.revision,
      scheduledAt: operation.args.data.scheduled_at,
      status: 'saving',
    };
    setMoves((previous) => new Map(previous).set(record.id, projection));
    const clearMove = () =>
      setMoves((previous) => {
        const next = new Map(previous);
        next.delete(record.id);
        return next;
      });
    try {
      const result = await api('update', operation.args);
      moveJournal.current.delete(record.id);
      applyRecords([result.record]);
      clearMove();
      success(day ? 'Scheduled for ' + day : 'Removed from the week', 1800);
      return 'saved';
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        setMoves((previous) =>
          new Map(previous).set(record.id, { ...projection, status: 'unknown' }),
        );
        onNotice('Move not confirmed. Retry the same request to reconcile it.');
        setRetry(record.id, {
          title: record.title,
          run: () => moveTaskDate(operation.record, operation.day),
        });
        void refresh({ background: true });
        return 'unknown';
      } else {
        moveJournal.current.delete(record.id);
        clearMove();
        onNotice(
          'Could not move task. Restored last confirmed position (' +
            (caught.code || 'error') +
            ').',
        );
      }
      void refresh({ background: true });
      return 'rejected';
    } finally {
      end(record.id);
    }
  }

  async function runOrder(operation) {
    if (operation.ids.some((id) => finishing.current.has(id))) return;
    operation.ids.forEach(begin);
    setOrdering(true);
    setOrderProjection(
      new Map(
        operation.steps
          .slice(operation.index)
          .flatMap((step) => [
            step,
            ...(step.siblingsChanged || []).map(({ record, data }) => ({ record, args: { data } })),
          ])
          .map(({ record, args }) => [record.id, { revision: record.revision, data: args.data }]),
      ),
    );
    try {
      while (operation.index < operation.steps.length) {
        const { args, op } = operation.steps[operation.index];
        const result = await api(op, args);
        operation.index++;
        applyRecords(result.records || [result.record]);
      }
      orderJournal.current = null;
      success('Task order saved', 1800);
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        setRetry(operation.ids[0], { title: 'task order', run: () => runOrder(operation) });
        onNotice(
          'Task order not confirmed (' +
            operation.index +
            '/' +
            operation.steps.length +
            ' writes confirmed). Retry the original request.',
        );
      } else {
        orderJournal.current = null;
        onNotice(
          operation.index
            ? 'Task order partially saved (' +
                operation.index +
                '/' +
                operation.steps.length +
                ' writes confirmed). Refreshed confirmed order.'
            : 'Could not move task (' + (caught.code || 'error') + ').',
        );
      }
      void refresh({ background: true });
    } finally {
      setOrderProjection(new Map());
      setOrdering(Boolean(orderJournal.current));
      operation.ids.forEach(end);
    }
  }

  function reorderTasks(plan) {
    const steps = plan.map(({ record, data, siblingsChanged }) => ({
      siblingsChanged,
      record,
      op:
        siblingsChanged ||
        (Object.hasOwn(data, 'section_id') &&
          (data.section_id || null) !== (record.data?.section_id || null))
          ? 'move_tree'
          : 'update',
      args: {
        id: record.id,
        expected_revision: record.revision,
        mutation_key: mutationKey(),
        data,
        ...(siblingsChanged
          ? {
              sibling_positions: siblingsChanged.map(({ record, data }) => ({
                id: record.id,
                expected_revision: record.revision,
                position: data.position,
              })),
            }
          : {}),
      },
    }));
    const ids = [
      ...new Set(
        steps.flatMap(({ record, op, siblingsChanged }) =>
          op === 'move_tree'
            ? [
                ...completionTargets(record, taskRecords).map((target) => target.id),
                ...(siblingsChanged || []).map(({ record }) => record.id),
              ]
            : [record.id],
        ),
      ),
    ];
    if (!ids.length || orderJournal.current || conflicts(ids)) return;
    const operation = { ids, index: 0, steps };
    orderJournal.current = operation;
    void runOrder(operation);
  }

  const retryMove = (id) => {
    const operation = moveJournal.current.get(id);
    if (operation) return moveTaskDate(operation.record, operation.day);
  };
  return {
    complete,
    moveTaskDate,
    moves,
    retryMove,
    activeTaskWrites: pendingTasks,
    pendingTasks: new Set([
      ...pendingTasks,
      ...moves.keys(),
      ...(orderJournal.current?.ids || []),
      ...(undo && undo.phase !== 'available' ? undo.ids : []),
      ...[...completionJournal.current.values()]
        .filter((operation) => !operation.blocked)
        .flatMap((operation) => operation.targets.map((target) => target.id)),
    ]),
    completionPhases,
    retries,
    exits,
    archiveTask,
    reorderTasks,
    ordering,
    orderProjection,
    undo,
    undoCompletion,
  };
}
