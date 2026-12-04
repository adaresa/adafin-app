/**
 * Runs `task` once the current call stack returns, before any timer. A thrown
 * error rejects the unawaited promise (an unhandled rejection, not a fatal).
 */
export const deferToMicrotask = (task: () => void): Promise<void> =>
  Promise.resolve().then(task);
