import { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';

// A route or background read can remove a successfully archived/restored row
// before its write receipt reaches the browser. Own the original request in App.
export function createSectionLifecycleJournal({ send, publish, refresh, onNotice }) {
  const operations = new Map();

  async function run(operation) {
    if (operation.phase === 'saving') return false;
    operation.phase = 'saving';
    publish(new Map(operations));
    try {
      await send(operation.action, operation.args);
    } catch (error) {
      if (isUnknownOutcome(error)) {
        operation.phase = 'unknown';
        publish(new Map(operations));
        onNotice('Section change not confirmed. Retry the original request.');
        await refresh();
        return false;
      }
      operations.delete(operation.args.id);
      publish(new Map(operations));
      await refresh();
      throw error;
    }
    operations.delete(operation.args.id);
    publish(new Map(operations));
    onNotice(operation.action === 'archive' ? 'Section archived' : 'Section restored', 2200);
    await refresh();
    return true;
  }

  return {
    change(action, options) {
      const record = options.record;
      if (operations.has(record.id)) return Promise.resolve(false);
      const operation = {
        action,
        title: record.title,
        phase: 'ready',
        args: {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: options.mutation_key || mutationKey(),
        },
      };
      operations.set(record.id, operation);
      return run(operation);
    },
    retry(id) {
      const operation = operations.get(id);
      if (operation?.phase !== 'unknown') return Promise.resolve(false);
      return run(operation).catch((error) => {
        onNotice(error.code || error.message || 'Could not change section');
        return false;
      });
    },
  };
}

export function useSectionLifecycle({ refresh, invalidateViews, onNotice }) {
  const [snapshot, publish] = useState(new Map());
  const callbacks = useRef({ refresh, invalidateViews, onNotice });
  callbacks.current = { refresh, invalidateViews, onNotice };
  const journal = useRef(null);
  if (!journal.current) {
    journal.current = createSectionLifecycleJournal({
      send: api,
      publish,
      refresh: async () => {
        callbacks.current.invalidateViews();
        await callbacks.current.refresh({ background: true });
      },
      onNotice: (...args) => callbacks.current.onNotice(...args),
    });
  }
  return {
    change: journal.current.change,
    pending: new Set(snapshot.keys()),
    retries: new Map(
      [...snapshot]
        .filter(([, operation]) => operation.phase === 'unknown')
        .map(([id, operation]) => [
          id,
          { title: operation.title, run: () => journal.current.retry(id) },
        ]),
    ),
  };
}
