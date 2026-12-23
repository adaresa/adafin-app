import { isLocalSubtitleIndex } from "@/features/player/subtitleIndex";
import type { LeftVideo } from "@/features/remote/playDevices";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { msToTicks } from "@/utils/time";
import type { NativePlayerCore, NativeSession } from "./session";

/** The native player's video for another device to go on with. A group's video belongs to the group. */
export const sessionAsLeft = (
  core: NativePlayerCore,
  session: NativeSession | null,
  positionMs?: number,
): LeftVideo | null => {
  if (
    !session?.committed ||
    core.syncRef.current.enabled ||
    isLiveTvItem(session.item)
  )
    return null;
  const left = {
    item: session.item,
    positionTicks: msToTicks(positionMs || session.positionMs),
  };
  // A download's tracks are the file's here, not the server's.
  if (session.offline) return left;
  return {
    ...left,
    mediaSourceId: session.mediaSourceId ?? undefined,
    audioIndex: session.currentAudioIndex,
    subtitleIndex: isLocalSubtitleIndex(session.currentSubtitleIndex)
      ? undefined
      : session.currentSubtitleIndex,
  };
};
