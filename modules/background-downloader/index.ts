import type { EventSubscription } from "expo-modules-core";
import { Platform } from "react-native";
import type {
  ActiveDownload,
  DownloadActivityMetadata,
  DownloadCompleteEvent,
  DownloadErrorEvent,
  DownloadProgressEvent,
  DownloadStartedEvent,
} from "./src/BackgroundDownloader.types";
import BackgroundDownloaderModule from "./src/BackgroundDownloaderModule";

const BackgroundDownloader = {
  /**
   * `headers`: custom proxy auth headers. Not persisted natively, so a queued
   * download that outlives the process has to be restarted from the app.
   */
  async startDownload(
    url: string,
    destinationPath?: string,
    metadata?: DownloadActivityMetadata,
    headers?: Record<string, string>,
  ): Promise<number> {
    return await BackgroundDownloaderModule.startDownload(
      url,
      destinationPath,
      metadata,
      headers,
    );
  },

  async enqueueDownload(
    url: string,
    destinationPath?: string,
    metadata?: DownloadActivityMetadata,
    headers?: Record<string, string>,
  ): Promise<number> {
    return await BackgroundDownloaderModule.enqueueDownload(
      url,
      destinationPath,
      metadata,
      headers,
    );
  },

  setLiveActivityEnabled(enabled: boolean): void {
    if (Platform.OS !== "ios") return;
    BackgroundDownloaderModule.setLiveActivityEnabled?.(enabled);
  },

  /** The App Group directory the Live Activity extension can read: posters go there. */
  getLiveActivityDirectory(): string | null {
    if (Platform.OS !== "ios") return null;
    return BackgroundDownloaderModule.getLiveActivityDirectory?.() ?? null;
  },

  /** Whether native took the cellular rule; if not, the caller enforces it. */
  setAllowsCellularAccess(allowed: boolean): boolean {
    if (
      Platform.OS !== "ios" ||
      typeof BackgroundDownloaderModule.setAllowsCellularAccess !== "function"
    ) {
      return false;
    }
    BackgroundDownloaderModule.setAllowsCellularAccess(allowed);
    return true;
  },

  cancelDownload(taskId: number): void {
    BackgroundDownloaderModule.cancelDownload(taskId);
  },

  /** Cancels the download of this URL, waiting or (iOS) already a task. */
  cancelQueuedDownload(url: string): void {
    BackgroundDownloaderModule.cancelQueuedDownload(url);
  },

  cancelAllDownloads(): void {
    BackgroundDownloaderModule.cancelAllDownloads();
  },

  async getActiveDownloads(): Promise<ActiveDownload[]> {
    return await BackgroundDownloaderModule.getActiveDownloads();
  },

  addProgressListener(
    listener: (event: DownloadProgressEvent) => void,
  ): EventSubscription {
    return BackgroundDownloaderModule.addListener(
      "onDownloadProgress",
      listener,
    );
  },

  addCompleteListener(
    listener: (event: DownloadCompleteEvent) => void,
  ): EventSubscription {
    return BackgroundDownloaderModule.addListener(
      "onDownloadComplete",
      listener,
    );
  },

  addErrorListener(
    listener: (event: DownloadErrorEvent) => void,
  ): EventSubscription {
    return BackgroundDownloaderModule.addListener("onDownloadError", listener);
  },

  addStartedListener(
    listener: (event: DownloadStartedEvent) => void,
  ): EventSubscription {
    return BackgroundDownloaderModule.addListener(
      "onDownloadStarted",
      listener,
    );
  },
};

export default BackgroundDownloader;

export type {
  ActiveDownload,
  DownloadActivityMetadata,
  DownloadCompleteEvent,
  DownloadErrorEvent,
  DownloadProgressEvent,
  DownloadStartedEvent,
};
