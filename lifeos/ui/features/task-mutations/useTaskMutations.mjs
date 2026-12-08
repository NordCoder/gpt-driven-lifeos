import { useEffect, useRef, useState } from 'react';
import { completionUndoRequest } from './undo-request.mjs';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { isTaskDone } from '../../entities/task/status.mjs';
import { nextRepeatDate } from '../../task-intent.mjs';
import { scheduleAtDay } from '../../shared/lib/planning-dates.mjs';
import { completionExitDelay } from './completion-motion.mjs';

const UNKNOWN_NOTICE = 'The result is unknown. Retry the same request to check it.';

function completionRequest(record) {
  if (isTaskDone(record)) {
    return {
      phase: 'complete',
      operation: 'update',
      args: {
        id: record.id,
        expected_revision: record.revision,
        mutation_key: mutationKey(),
        data: { status: 'todo', completed_at: null },
      },
      record,
    };
  }

  const next = nextRepeatDate(record);
  if (record.data?.repeat && !next) return null;
  const {
    completed_at: _completedAt,
    routine_id: _routineId,
    routine_date: _routineDate,
    scheduled_at,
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
          due_date: next,
          ...(scheduled_at && {
            scheduled_at: new Date(
              next + 'T' + new Date(scheduled_at).toTimeString().slice(0, 8),
            ).toISOString(),
          }),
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
  return {
    record,
    day,
    args: {
      id: record.id,
      expected_revision: record.revision,
      mutation_key: mutationKey(),
      data: {
        scheduled_at: scheduleAtDay(day, record.data?.scheduled_at) || null,
        scheduled_has_time: Boolean(day && record.data?.scheduled_has_time === true),
      },
    },
  };
}

/**
 * Own the in-memory mutation journals independently of pages and navigation.
 * A retry reuses the saved request, not the current editor state or revision.
 */
export function useTaskMutations({ applyRecords, refresh, onNotice }) {
  const finishing = useRef(new Set());
  const completionJournal = useRef(new Map());
  const moveJournal = useRef(new Map());
  const [retryCompletion, setRetryCompletion] = useState(null);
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
          completionJournal.current.has(id) ||
          moveJournal.current.has(id),
      )
    ) {
      onNotice('Finish pending task changes before undoing completion.');
      return;
    }
    publishUndo({ ...operation, phase: 'saving' });
    operation.ids.forEach((id) => finishing.current.add(id));
    setPendingTasks((previous) => new Set([...previous, ...operation.ids]));
    try {
      const result = await api('restore_tree', operation.args);
      applyRecords(result.records);
      publishUndo(null);
      success('Completion undone', 2200);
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

  function setCompletionPhase(id, phase) {
    setCompletionPhases((previous) => {
      const next = new Map(previous);
      if (phase) next.set(id, phase);
      else next.delete(id);
      return next;
    });
  }

  function begin(id) {
    finishing.current.add(id);
    setPendingTasks((previous) => new Set(previous).add(id));
    setRetryCompletion(null);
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

  async function complete(record) {
    if (finishing.current.has(record.id) || moveJournal.current.has(record.id)) return;
    let operation = completionJournal.current.get(record.id);
    if (operation?.blocked) {
      onNotice(
        'The recurring task changed after its next occurrence was created. Review both tasks before continuing.',
      );
      return;
    }
    if (!operation) {
      operation = completionRequest(record);
      if (!operation) {
        onNotice('Repeat not recognized. Use daily, weekly, or a weekday.');
        return;
      }
      completionJournal.current.set(record.id, operation);
    }

    begin(record.id);
    setCompletionPhase(record.id, 'checking');
    try {
      if (operation.phase === 'repeat') {
        const created = await api('create', operation.repeatArgs);
        applyRecords([created.record]);
        operation.phase = 'complete';
      }
      const result = await api(operation.operation, operation.args);
      // Animate only a confirmed mutation out of the list. Unknown outcomes stay retryable.
      setCompletionPhase(record.id, 'leaving');
      const delay = completionExitDelay();
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      applyRecords(result.records || [result.record]);
      completionJournal.current.delete(record.id);
      const undoRequest = completionUndoRequest(operation, result);
      if (undoRequest && !['saving', 'unknown'].includes(undoJournal.current?.phase)) {
        publishUndo({ ...undoRequest, phase: 'available' });
      }
      success(operation.operation === 'update' ? 'Task reopened' : 'Task completed', 2200);
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        onNotice(UNKNOWN_NOTICE);
        setRetryCompletion(() => () => complete(operation.record));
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
      setCompletionPhase(record.id, null);
      end(record.id);
    }
  }

  async function moveTaskDate(record, day) {
    if (finishing.current.has(record.id) || completionJournal.current.has(record.id))
      return 'skipped';
    let operation = moveJournal.current.get(record.id);
    if (operation && operation.day !== day) {
      onNotice('Finish checking the previous move before scheduling another day.');
      return 'skipped';
    }
    if (!operation) {
      operation = moveRequest(record, day);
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
        setRetryCompletion(() => () => moveTaskDate(operation.record, operation.day));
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

  const retryMove = (id) => {
    const operation = moveJournal.current.get(id);
    if (operation) return moveTaskDate(operation.record, operation.day);
  };
  return {
    complete,
    moveTaskDate,
    moves,
    retryMove,
    pendingTasks: new Set([...pendingTasks, ...moves.keys()]),
    completionPhases,
    retryCompletion,
    undo,
    undoCompletion,
  };
}
