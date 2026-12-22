import { useEffect, useState } from "react";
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
