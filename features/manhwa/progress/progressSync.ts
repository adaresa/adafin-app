/**
 * The app's one progress queue and the session it flushes through
 * (app-v1-spec §2.7).
 *
 * The reader records a read; it is queued and sent at once while online. A
 * temporary failure leaves it queued and tries again with backoff, on the
 * next foreground, when the network comes back, and when a new bridge session
 * is ready (`useProgressSync`). Each attempt reads the session, server and
 * account when it runs, never when it was scheduled.
 */

import {
  MANHWA_BACKGROUND_SESSION_WAIT_MS,
  MANHWA_PROGRESS_STORAGE_KEY,
  MANHWA_RETRY_BASE_MS,
  MANHWA_RETRY_MAX_MS,
} from "@/constants/Manhwa";
import {
  manhwaAccessAtom,
  manhwaSessionAtom,
  manhwaSourceAtom,
} from "@/features/manhwa/session/state";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { serverKey } from "@/utils/capabilities/parse";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import {
  type FlushResult,
  type OnProgressSettled,
  type ProgressEntry,
  ProgressQueue,
  type ProgressScope,
  persistentProgressStore,
} from "./progressQueue";

/** On disk, so a read made offline survives the app being killed (§2.7). */
export const progressQueue = new ProgressQueue(
  persistentProgressStore(storage, MANHWA_PROGRESS_STORAGE_KEY),
);

const settledListeners = new Set<OnProgressSettled>();

/** Hears every read the server answered for; returns the unsubscribe. */
export const onProgressSettled = (listener: OnProgressSettled) => {
  settledListeners.add(listener);
  return () => {
    settledListeners.delete(listener);
  };
};

let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAttempt = 0;

const currentScope = (): ProgressScope | undefined => {
  const basePath = store.get(apiAtom)?.basePath;
  const userId = store.get(userAtom)?.Id;
  return basePath && userId
    ? { serverKey: serverKey(basePath), userId }
    : undefined;
};

/**
 * Sends what is queued for the signed-in account. Resolves undefined when
 * there is no ready session to send through; the session becoming ready
 * flushes again.
 */
export const flushProgress = async (): Promise<FlushResult | undefined> => {
  const session = store.get(manhwaSessionAtom);
  const source = store.get(manhwaSourceAtom);
  const scope = currentScope();
  if (!session || !source || !scope) return undefined;
  if (session.access.state !== "ready") return undefined;

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  const result = await progressQueue.flush(
    scope,
    (entry) => source.sendProgress(session, entry),
    (entry, outcome) => {
      if (outcome !== "saved") {
        // Local log only: no reader metrics leave the device.
        writeInfoLog(`Manhwa progress not kept by the server: ${outcome}`);
      }
      for (const listener of settledListeners) listener(entry, outcome);
    },
  );
  if (result.blocked) {
    const delay =
      result.blocked.retryAfterMs ??
      Math.min(MANHWA_RETRY_MAX_MS, MANHWA_RETRY_BASE_MS * 2 ** retryAttempt);
    retryAttempt += 1;
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        void flushProgress();
      }, delay);
    }
  } else {
    retryAttempt = 0;
  }
  return result;
};

/**
 * Resolves once the session is ready, or false when it does not become ready
 * within `timeoutMs` (no session, no network, refused).
 */
const waitForReadySession = (timeoutMs: number): Promise<boolean> => {
  const isReady = () =>
    store.get(manhwaSessionAtom)?.access.state === "ready" &&
    store.get(manhwaAccessAtom).access.state === "ready";
  if (isReady()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const stop = store.sub(manhwaAccessAtom, () => {
      if (!isReady()) return;
      clearTimeout(timer);
      stop();
      resolve(true);
    });
    const timer = setTimeout(() => {
      stop();
      resolve(false);
    }, timeoutMs);
  });
};

/**
 * The background run (expo-background-task): the app may have been woken
 * just for this, so the session is still being opened; wait a little for it,
 * then send what is queued. True when nothing is left for this account.
 */
export const flushProgressInBackground = async (
  timeoutMs: number = MANHWA_BACKGROUND_SESSION_WAIT_MS,
): Promise<boolean> => {
  const scope = currentScope();
  if (!scope) return true;
  const queued = progressQueue
    .pending()
    .some(
      (entry) =>
        entry.serverKey === scope.serverKey && entry.userId === scope.userId,
    );
  if (!queued) return true;
  if (!(await waitForReadySession(timeoutMs))) return false;
  const result = await flushProgress();
  return Boolean(result && !result.blocked);
};

/** Queues a read and sends it straight away when possible. */
export const recordProgress = (entry: ProgressEntry): void => {
  if (progressQueue.enqueue(entry)) void flushProgress();
};

/** The queued read of a book for the signed-in account, if any. */
export const queuedProgress = (bookId: string): ProgressEntry | undefined => {
  const scope = currentScope();
  return scope ? progressQueue.latest(scope, bookId) : undefined;
};
