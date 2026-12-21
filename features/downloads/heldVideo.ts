import { useCallback, useSyncExternalStore } from "react";
import { failedVideos } from "./failedVideos";
import type { FailedVideo, ParkedVideo } from "./model";
import { parkedStore } from "./parkedStore";

export type HeldStatus = "paused" | "waitingForWifi" | "queued" | "failed";

/**
 * How a video the hub holds outside the engine shows where only the engine's
 * own downloads are followed: undefined when the hub holds nothing of it.
 */
export const heldStatus = (
  parked: Pick<ParkedVideo, "reason"> | undefined,
  failed: Pick<FailedVideo, "waitsFor"> | undefined,
): HeldStatus | undefined => {
  if (parked) return parked.reason === "wifi" ? "waitingForWifi" : "paused";
  if (!failed) return undefined;
  if (failed.waitsFor === "wifi") return "waitingForWifi";
  return failed.waitsFor === "network" ? "queued" : "failed";
};

const subscribe = (onChange: () => void) => {
  const stops = [
    parkedStore.subscribe(onChange),
    failedVideos.subscribe(onChange),
  ];
  return () => {
    for (const stop of stops) stop();
  };
};

export const useHeldVideo = (
  itemId: string | null | undefined,
): HeldStatus | undefined =>
  useSyncExternalStore(
    subscribe,
    useCallback(
      () =>
        itemId
          ? heldStatus(parkedStore.get(itemId), failedVideos.get(itemId))
          : undefined,
      [itemId],
    ),
  );
