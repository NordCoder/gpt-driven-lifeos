import { isUnknownOutcome } from '../../shared/api/client.mjs';
import { sectionBatchPlan } from './section-order.mjs';

// Each acknowledged step advances once. Unknown results retain the immutable
// request in App even if refresh or navigation removes the original control.
export function createSectionBatchJournal({ send, refresh, publish, onNotice, makeKey }) {
  let operation = null;
  const emit = () => publish(operation && { ...operation });

  async function run() {
    if (!operation || operation.phase === 'saving') return false;
    operation.phase = 'saving';
    emit();
    try {
      while (operation.index < operation.steps.length) {
        const step = operation.steps[operation.index];
        if (step.resolveSection) step.args.data.section_id = operation.sectionId;
        const result = await send(step.op, step.args);
        if (step.createsSection) {
          if (!result?.record?.id)
            throw Object.assign(Error('Missing section receipt'), { code: 'OUTCOME_UNKNOWN' });
          operation.sectionId = result.record.id;
        }
        operation.index++;
      }
    } catch (error) {
      if (isUnknownOutcome(error)) {
        operation.phase = 'unknown';
        emit();
        onNotice(
          'Section change not confirmed (' +
            operation.index +
            '/' +
            operation.steps.length +
            ' writes confirmed). Retry the original request.',
        );
      } else {
        const count = operation.index;
        onNotice(
          (count ? count + ' section writes saved before failure. ' : 'Section change rejected. ') +
            (error.code || error.message || 'error'),
        );
      }
      const unknown = operation.phase === 'unknown';
      try {
        await refresh();
      } finally {
        if (!unknown) {
          operation = null;
          emit();
        }
      }
      return false;
    }
    const message = operation.action === 'convert' ? 'Section saved' : 'Section order saved';
    try {
      await refresh();
    } finally {
      operation = null;
      emit();
    }
    onNotice(message, 2200);
    return true;
  }

  return {
    change(action, options, constraints) {
      if (operation) return Promise.resolve(false);
      const plan = sectionBatchPlan(action, options, constraints, makeKey);
      if (!plan.steps.length) return Promise.resolve(false);
      operation = { ...plan, action, index: 0, phase: 'ready' };
      return run();
    },
    retry() {
      if (operation?.phase !== 'unknown') return Promise.resolve(false);
      return run();
    },
  };
}
