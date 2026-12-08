import type { EventSubscription } from "expo-modules-core";

export interface DownloadProgressEvent {
  taskId: number;
  bytesWritten: number;
  totalBytes: number;
  progress: number;
  /** Echoed from the enqueue metadata, on every event; absent without it. */
  itemId?: string;
}

export interface DownloadCompleteEvent {
  taskId: number;
  filePath: string;
  url: string;
  itemId?: string;
}

export interface DownloadErrorEvent {
  taskId: number;
  error: string;
  itemId?: string;
  /**
   * iOS: not a failure. The system cancelled the task (a force quit, Background
   * App Refresh off, low resources), or it has to be created again with headers
   * native no longer has; JS queues the download again.
   */
  interrupted?: boolean;
  /**
   * iOS: why the system cancelled it ("forceQuit", "backgroundUpdatesDisabled",
   * "insufficientResources", "other") or "recreate". Background App Refresh off
   * comes as a real error, not an interruption: queuing it again would loop.
   */
  reason?: string;
}

export interface DownloadStartedEvent {
  taskId: number;
  url: string;
  itemId?: string;
}

export interface ActiveDownload {
  /** `-1` for a queued entry, which has no task yet. */
  taskId: number;
  url: string;
  itemId?: string;
  destinationPath?: string;
  /**
   * `settling` (iOS): restored at launch, its completion or cancellation still
   * to be delivered; JS waits for it rather than queueing it again.
   */
  state?: "running" | "queued" | "settling";
  /** iOS, a running task: the cellular rule it was created with, which it keeps. */
  allowsCellular?: boolean;
}

/**
 * iOS: what the Live Activity renders. The URLSession delegate drives it after iOS has torn down
 * the JS runtime, so nothing here may be resolved later; `labels` arrive translated.
 */
export interface DownloadActivityMetadata {
  itemId: string;
  title: string;
  subtitle: string;
  /** In `getLiveActivityDirectory()`. */
  posterFileName?: string;
  /** The expected size: a transcode sends no Content-Length, and a waiting download none yet. */
  estimatedTotalBytes?: number;
  /**
   * Keyed by state: `downloading` | `completed` | `failed` | `queued`; and
   * `downloading_count` | `queued_count`, with a `{count}` for native to fill.
   */
  labels: Record<string, string>;
  /**
   * A server transcode: iOS runs only a couple at once and returns `-1` from
   * `enqueueDownload` for the rest, which start later (`onDownloadStarted`).
   */
  transcoded?: boolean;
}

export interface BackgroundDownloaderModuleType {
  startDownload(
    url: string,
    destinationPath?: string,
    metadata?: DownloadActivityMetadata,
    headers?: Record<string, string>,
  ): Promise<number>;
  enqueueDownload(
    url: string,
    destinationPath?: string,
    metadata?: DownloadActivityMetadata,
    headers?: Record<string, string>,
  ): Promise<number>;
  cancelDownload(taskId: number): void;
  cancelQueuedDownload(url: string): void;
  cancelAllDownloads(): void;
  getActiveDownloads(): Promise<ActiveDownload[]>;
  // iOS only.
  setLiveActivityEnabled?(enabled: boolean): void;
  getLiveActivityDirectory?(): string | null;
  /** For downloads begun from now on, on cellular and expensive or constrained networks. */
  setAllowsCellularAccess?(allowed: boolean): void;
  addListener(
    eventName: string,
    listener: (event: any) => void,
  ): EventSubscription;
}
