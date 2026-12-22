import { EventEmitter } from "eventemitter3";
import type { DownloadCompleteEvent, DownloadErrorEvent } from "./types";

class AudioStorageEventEmitter extends EventEmitter<{
  complete: (event: DownloadCompleteEvent) => void;
  error: (event: DownloadErrorEvent) => void;
  /** A download began or was called off, or a stored track was deleted or got its details. */
  change: (event: { itemId: string }) => void;
}> {}

export const audioStorageEvents = new AudioStorageEventEmitter();
