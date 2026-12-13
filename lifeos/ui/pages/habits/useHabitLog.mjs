import { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';
import { setCount } from '../../../domain/habit.mjs';

export function useHabitLog(applyRecords, refresh, notice) {
  const journal = useRef(new Map());
  const [operations, setOperations] = useState(new Map());
  function publish(id, operation) {
    if (operation) journal.current.set(id, operation);
    else journal.current.delete(id);
    setOperations(new Map(journal.current));
  }
  async function send(args) {
    const { id } = args;
    if (journal.current.get(id)?.saving) return;
    publish(id, { args, saving: true });
    try {
      const result = await api('update', args);
      applyRecords([result.record], 'habits');
      publish(id, null);
      void refresh({ background: true });
    } catch (error) {
      if (isUnknownOutcome(error)) {
        publish(id, { args, saving: false });
        notice('Habit change not confirmed. Retry the original request.');
      } else {
        publish(id, null);
        notice(
          error.code === 'REVISION_CONFLICT'
            ? 'Habit changed elsewhere. Review the latest count.'
            : 'Could not save habit: ' + (error.code || 'error'),
        );
        void refresh({ background: true });
      }
    }
  }
  return {
    operations,
    retry: (id) => {
      const operation = journal.current.get(id);
      if (operation && !operation.saving) void send(operation.args);
    },
    log: (record, day, value) => {
      if (journal.current.has(record.id)) return;
      void send({
        id: record.id,
        expected_revision: record.revision,
        mutation_key: mutationKey(),
        data: { habit: setCount(record.data.habit, day, value) },
      });
    },
  };
}
