import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { atom } from "jotai";

/**
 * The order one Shuffle or Play All lined up. In the Jotai store it survives the
 * `router.replace` remount of each TV item transition, so `usePlaybackManager`
 * keeps walking it.
 */
export interface ShuffleQueue {
  items: BaseItemDto[];
}

export const shuffleQueueAtom = atom<ShuffleQueue | null>(null);
