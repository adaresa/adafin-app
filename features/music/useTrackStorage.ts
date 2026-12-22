import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useReducer, useState } from "react";
import {
  audioStorageEvents,
  isPermanentDownloading,
  isPermanentlyDownloaded,
} from "@/providers/AudioStorage";

export type TrackStorage = "none" | "downloading" | "downloaded";

const readStorage = (trackId: string | undefined): TrackStorage =>
  isPermanentlyDownloaded(trackId)
    ? "downloaded"
    : isPermanentDownloading(trackId)
      ? "downloading"
      : "none";

/** Whether a track was downloaded to keep, followed while a download runs. */
export const useTrackStorage = (trackId: string | undefined): TrackStorage => {
  const [status, setStatus] = useState(() => readStorage(trackId));

  useEffect(() => {
    // A recycled row is another track.
    setStatus(readStorage(trackId));
    const follow = (event: { itemId: string }) => {
      if (event.itemId === trackId) setStatus(readStorage(trackId));
    };
    // Told before the download is off the list, so not read from it.
    const failed = (event: { itemId: string }) => {
      if (event.itemId === trackId) setStatus("none");
    };
    audioStorageEvents.on("change", follow);
    audioStorageEvents.on("complete", follow);
    audioStorageEvents.on("error", failed);
    return () => {
      audioStorageEvents.off("change", follow);
      audioStorageEvents.off("complete", follow);
      audioStorageEvents.off("error", failed);
    };
  }, [trackId]);

  return status;
};

/** Whether every one of these is on the phone (`isStored`, stable), or some still download to be kept. */
export const useTracksStorage = (
  tracks: readonly BaseItemDto[],
  isStored: (itemId: string | undefined) => boolean,
): TrackStorage => {
  const [, readAgain] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const ids = new Set(tracks.map((track) => track.Id));
    let on = true;
    const follow = (event: { itemId: string }) => {
      if (!ids.has(event.itemId)) return;
      // Told before a finished or failed download is off the list.
      queueMicrotask(() => {
        if (on) readAgain();
      });
    };
    audioStorageEvents.on("change", follow);
    audioStorageEvents.on("complete", follow);
    audioStorageEvents.on("error", follow);
    return () => {
      on = false;
      audioStorageEvents.off("change", follow);
      audioStorageEvents.off("complete", follow);
      audioStorageEvents.off("error", follow);
    };
  }, [tracks]);

  if (tracks.every((track) => isStored(track.Id))) return "downloaded";
  return tracks.some((track) => isPermanentDownloading(track.Id))
    ? "downloading"
    : "none";
};
