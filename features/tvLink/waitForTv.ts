import type { createStore } from "jotai";
import {
  type PlayDevice,
  playDevicesAtom,
} from "@/features/remote/playDevices";
import type { NetworkTv } from "@/modules/tv-link";
import { knownTvsAtom } from "./closedTvs";

type Store = ReturnType<typeof createStore>;

/** Which device this TV turns out to be, once Adafin runs on it; null when it doesn't come up in time. */
export const waitForTv = (
  store: Store,
  tv: NetworkTv,
  {
    openBefore,
    timeoutMs,
    signal,
  }: {
    /** Device ids that had it open already: none of those is this one. */
    openBefore: ReadonlySet<string>;
    timeoutMs: number;
    signal: AbortSignal;
  },
): Promise<PlayDevice | null> =>
  new Promise((resolve) => {
    const find = () => {
      const known = store.get(knownTvsAtom);
      const itself = known.find(({ networkId }) => networkId === tv.id);
      return store
        .get(playDevicesAtom)
        .find(({ deviceId }) =>
          itself
            ? deviceId === itself.deviceId
            : !openBefore.has(deviceId) &&
              known.some((other) => other.deviceId === deviceId),
        );
    };
    const finish = (device: PlayDevice | null) => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener("abort", abandon);
      resolve(device);
    };
    const look = () => {
      const device = find();
      if (device) finish(device);
    };
    const abandon = () => finish(null);
    const timer = setTimeout(abandon, timeoutMs);
    const unsubscribe = store.sub(playDevicesAtom, look);
    signal.addEventListener("abort", abandon);
    look();
  });
