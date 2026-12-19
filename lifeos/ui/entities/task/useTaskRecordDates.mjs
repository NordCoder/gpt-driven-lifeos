import { useCallback, useSyncExternalStore } from 'react';
import { localDate } from '../../config.mjs';
import { taskRecordDates } from './presentation.mjs';
import { isOpenTask } from './status.mjs';
import { subscribeClock } from '../../shared/lib/local-clock.mjs';

export function useTaskRecordDates(record, groupDay) {
  const data = record?.data;
  const hasDates = Boolean(data?.scheduled_at || data?.due_date);
  const at =
    record && isOpenTask(record) && data?.scheduled_has_time === true
      ? Date.parse(data.scheduled_at)
      : NaN;
  const subscribe = useCallback(
    (listener) => (hasDates ? subscribeClock(listener, at) : () => {}),
    [hasDates, at],
  );
  const snapshot = () => {
    if (!hasDates) return '';
    const now = new Date();
    return localDate(now.toISOString()) + ':' + (at < +now);
  };
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return record ? taskRecordDates(record, new Date(), groupDay) : [];
}
