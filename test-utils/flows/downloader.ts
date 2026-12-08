/**
 * The native video downloader (`modules/background-downloader`) for the flow
 * tests: it downloads what the app enqueues, one transfer at a time as the
 * native one does, over the phone's network (`network.ts`), and sends the
 * same events. The file lands on the test's disk (`fileSystem.ts`).
 * `setup.ts` installs it.
 */
import { disk } from "./fileSystem";
import { appFetch } from "./network";

type Listener = (event: Record<string, unknown>) => void;

export interface Transfer {
  taskId: number;
  url: string;
  destination: string;
  itemId?: string;
  headers: Record<string, string>;
  state: "queued" | "running" | "done" | "failed" | "cancelled";
  bytes: number;
  /** What the server said it would send, from Content-Length. */
  total?: number;
  contentType?: string;
  error?: string;
}

const listeners = new Map<string, Set<Listener>>();
const transfers: Transfer[] = [];
let nextTaskId = 1;
let running: Promise<void> | undefined;

const emit = (event: string, payload: Record<string, unknown>) => {
  for (const listener of listeners.get(event) ?? []) listener(payload);
};

/** Read through a call: the transfer below narrows `state` and cannot see a cancel. */
const cancelled = (job: Transfer) => job.state === "cancelled";

const transfer = async (job: Transfer) => {
  job.state = "running";
  emit("onDownloadStarted", {
    taskId: job.taskId,
    url: job.url,
    itemId: job.itemId,
  });
  try {
    const response = await appFetch(job.url, { headers: job.headers });
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }
    job.contentType = response.headers.get("content-type") ?? undefined;
    const total = Number(response.headers.get("content-length")) || 0;
    job.total = total || undefined;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (cancelled(job)) {
        await reader.cancel();
        return;
      }
      job.bytes += value.byteLength;
      chunks.push(value);
      emit("onDownloadProgress", {
        taskId: job.taskId,
        bytesWritten: job.bytes,
        totalBytes: total,
        progress: total ? job.bytes / total : 0,
        itemId: job.itemId,
      });
    }
    disk.write(job.destination, Buffer.concat(chunks));
    job.state = "done";
    emit("onDownloadComplete", {
      taskId: job.taskId,
      filePath: job.destination,
      url: job.url,
      itemId: job.itemId,
    });
  } catch (error) {
    if (cancelled(job)) return;
    job.state = "failed";
    job.error = error instanceof Error ? error.message : String(error);
    emit("onDownloadError", {
      taskId: job.taskId,
      error: job.error,
      itemId: job.itemId,
    });
  }
};

/** Runs the queue, one transfer after another. */
const drain = () => {
  running ??= (async () => {
    for (;;) {
      const next = transfers.find((job) => job.state === "queued");
      if (!next) break;
      await transfer(next);
    }
    running = undefined;
  })();
};

const enqueue = async (
  url: string,
  destination = "",
  metadata?: { itemId?: string },
  headers: Record<string, string> = {},
) => {
  const job: Transfer = {
    taskId: nextTaskId++,
    url,
    destination,
    itemId: metadata?.itemId,
    headers,
    state: "queued",
    bytes: 0,
  };
  transfers.push(job);
  drain();
  return job.taskId;
};

const cancel = (job: Transfer | undefined) => {
  if (job && (job.state === "queued" || job.state === "running")) {
    job.state = "cancelled";
  }
};

/** The native module, as `requireNativeModule("BackgroundDownloader")` gives it. */
export const backgroundDownloaderModule = {
  startDownload: enqueue,
  enqueueDownload: enqueue,
  cancelDownload: (taskId: number) =>
    cancel(transfers.find((job) => job.taskId === taskId)),
  // As on iOS: the download of this URL wherever it is, waiting or running.
  cancelQueuedDownload: (url: string) => {
    for (const job of transfers) if (job.url === url) cancel(job);
  },
  cancelAllDownloads: () => {
    for (const job of transfers) cancel(job);
  },
  getActiveDownloads: async () =>
    transfers
      .filter((job) => job.state === "queued" || job.state === "running")
      .map((job) => ({
        taskId: job.state === "running" ? job.taskId : -1,
        url: job.url,
        itemId: job.itemId,
        destinationPath: job.destination,
        state: job.state,
      })),
  setLiveActivityEnabled: () => {},
  getLiveActivityDirectory: () => null,
  setAllowsCellularAccess: () => {},
  addListener: (event: string, listener: Listener) => {
    const set = listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    listeners.set(event, set);
    return { remove: () => set.delete(listener) };
  },
};

export const fakeDownloader = {
  /** Every transfer the app asked for, in order. */
  transfers: () => [...transfers],
  /** Resolves once nothing is queued or running. */
  async settled() {
    while (running) await running;
  },
  /** Cancels what is left and forgets everything; call in `afterEach`. */
  async reset() {
    backgroundDownloaderModule.cancelAllDownloads();
    await this.settled();
    transfers.length = 0;
  },
};
