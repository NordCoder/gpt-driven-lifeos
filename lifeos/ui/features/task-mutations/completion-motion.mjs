// Match the task exit animation. Skip artificial latency for reduced motion.
export const TASK_EXIT_MS = 180;

export function completionExitDelay(
  reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false,
) {
  return reduced ? 0 : TASK_EXIT_MS;
}
