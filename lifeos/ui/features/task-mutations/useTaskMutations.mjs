import { useEffect, useMemo, useRef, useState } from 'react';
import { completionTargets, loadedTaskBranch, visiblePhases } from './optimistic-exit.mjs';
import { completionUndoRequest } from './undo-request.mjs';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { checkedScheduleAtDay } from '../../shared/lib/planning-dates.mjs';
import { completionExitDelay } from './completion-motion.mjs';

const UNKNOWN_NOTICE = 'The result is unknown. Retry the same request to check it.';

function completionRequest(record) {
  const legacy = Boolean(record.data?.repeat && !record.data?.recurrence);
  if (isTaskDone(record)) {
    const recurrent = Boolean(record.data?.recurrence || legacy);
    return {
      operation: recurrent ? 'restore_tree' : 'update',
      args: {
        id: record.id,
        expected_revision: record.revision,
        mutation_key: mutationKey(),
        ...(legacy && { legacy_reopen: true }),
        ...(!recurrent && { data: { status: 'todo', completed_at: null } }),
      },
      record,
    };
  }

  return {
    operation: 'complete_tree',
    args: {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: 'complete_' + record.id + '_' + record.revision,
      ...(legacy && { legacy_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }),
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
export function useTaskMutations({ applyRecords, refresh, onNotice, taskRecords = [] }) {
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
  const [activeTaskWrites, setActiveTaskWrites] = useState(() => new Set());
  const completionPhases = useMemo(() => visiblePhases(taskRecords, exits), [taskRecords, exits]);
  // Use only published snapshots in render. Unknown outcomes keep the
  // affected rows locked while their spinners stop.
  const pendingTasks = useMemo(() => {
    if (!retries.size && undo?.phase !== 'unknown') return activeTaskWrites;
    const ids = new Set(activeTaskWrites);
    for (const retry of retries.values()) {
      for (const id of retry.ids) ids.add(id);
    }
    if (undo?.phase === 'unknown') {
      for (const id of undo.ids) ids.add(id);
    }
    return ids;
  }, [activeTaskWrites, retries, undo]);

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
    if (conflicts(operation.ids, operation)) {
      onNotice('Finish pending task changes before undoing completion.');
      return;
    }
    publishUndo({ ...operation, phase: 'saving' });
    begin(operation.ids);
    try {
      const result = await api(operation.op, operation.args);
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
      end(operation.ids);
    }
  }

  function setRetry(ids, retry) {
    setRetries((previous) => new Map(previous).set(ids[0], { ...retry, ids }));
  }

  function projectExit(targets, phase, archive = false) {
    const animation = archive ? 'archiving' : 'leaving';
    setExits((previous) => {
      const next = new Map(previous);
      for (const target of targets) {
        if (phase) next.set(target.id, { revision: target.revision, phase, animation });
        else next.delete(target.id);
      }
      return next;
    });
  }

  // The ref blocks another click immediately, including in the same React
  // batch. Publish one immutable snapshot for the whole operation.
  function begin(ids) {
    const previousUndo = undoJournal.current;
    if (previousUndo?.phase === 'available' && ids.some((id) => previousUndo.ids.includes(id))) {
      publishUndo(null);
    }
    for (const id of ids) finishing.current.add(id);
    setActiveTaskWrites(new Set(finishing.current));
    setRetries((previous) => {
      if (!previous.size || !ids.some((id) => previous.has(id))) return previous;
      const next = new Map(previous);
      for (const id of ids) next.delete(id);
      return next;
    });
  }

  function end(ids) {
    for (const id of ids) finishing.current.delete(id);
    setActiveTaskWrites(new Set(finishing.current));
  }

  function success(message, duration) {
    onNotice(message, duration);
    void refresh({ background: true });
  }

  function conflicts(ids, resuming) {
    for (const id of ids) {
      if (finishing.current.has(id)) return true;
      const move = moveJournal.current.get(id);
      if (move && move !== resuming) return true;
    }
    const affected = new Set(ids);
    const overlaps = (id) => affected.has(id);
    const undo = undoJournal.current;
    if (undo && undo !== resuming && undo.phase !== 'available' && undo.ids.some(overlaps))
      return true;
    if (orderJournal.current?.ids.some(overlaps)) return true;
    for (const operation of completionJournal.current.values()) {
      if (operation.targets.some((target) => affected.has(target.id))) return true;
    }
    return false;
  }

  async function runExit(operation) {
    const { record, targets } = operation;
    if (completionJournal.current.get(record.id) !== operation) return;
    if (targets.some((target) => finishing.current.has(target.id))) return;
    const animated = !['update', 'restore_tree'].includes(operation.operation);
    const ids = targets.map((target) => target.id);
    begin(ids);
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
        // The confirmation belongs to the receipt. An unrelated save can now
        // publish its own notice without relabeling this task's Undo button.
        success('');
        return;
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
        setRetry(ids, { title: record.title, run: () => runExit(operation) });
      } else {
        completionJournal.current.delete(record.id);
        if (caught.field === 'recurrence.historical_successor')
          onNotice(
            'A previous client created a separate occurrence. Review both tasks before continuing.',
          );
        else if (caught.field === 'recurrence.unsupported_legacy_rule')
          onNotice('Stored repeat rule is not supported. Edit Repeat to set a valid schedule.');
        else if (caught.field === 'recurrence.unavailable_legacy_wall_time')
          onNotice('The next local time is unavailable. Edit the scheduled time first.');
        else if (caught.field === 'recurrence.descendant')
          onNotice('Complete recurring subtasks individually first.');
        else onNotice(caught.code || 'Could not update task');
      }
      void refresh({ background: true });
    } finally {
      clearTimeout(timer);
      if (animated) projectExit(targets, null);
      end(ids);
    }
  }

  function complete(record) {
    if (completionJournal.current.has(record.id)) return;
    const operation = completionRequest(record);
    // Reopening a recurring task reverses the whole completion, just like Undo.
    // Only the matching receipt knows which children and successor it changed.
    const group = undoJournal.current;
    if (
      operation.operation === 'restore_tree' &&
      group?.phase === 'available' &&
      group.op === operation.operation &&
      group.args.id === record.id &&
      group.args.expected_revision === record.revision
    ) {
      void undoCompletion();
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
      record,
      targets: [record],
      args: { id: record.id, expected_revision: record.revision, mutation_key: mutationKey() },
    };
    completionJournal.current.set(record.id, operation);
    void runExit(operation);
    return true;
  }

  async function moveTaskDate(record, day) {
    let operation = moveJournal.current.get(record.id);
    if (conflicts([record.id], operation)) return 'skipped';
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

    const ids = [record.id];
    begin(ids);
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
        setRetry(ids, {
          title: record.title,
          run: () => {
            if (moveJournal.current.get(record.id) === operation)
              return moveTaskDate(operation.record, operation.day);
          },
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
      end(ids);
    }
  }

  async function runOrder(operation) {
    if (orderJournal.current !== operation) return;
    if (operation.ids.some((id) => finishing.current.has(id))) return;
    begin(operation.ids);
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
        setRetry(operation.ids, { title: 'task order', run: () => runOrder(operation) });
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
      end(operation.ids);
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
                ...loadedTaskBranch(record, taskRecords).map((target) => target.id),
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
    activeTaskWrites,
    pendingTasks,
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
