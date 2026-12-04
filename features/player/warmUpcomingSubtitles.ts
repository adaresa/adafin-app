import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import type { generateDeviceProfile } from "@/utils/profiles/native";
import { prefetchExternalSubtitles } from "./externalSubtitles";

/**
 * Cache the next episode's sidecar subtitles while something else plays, so
 * they show from its first frame. Resolves false when the swap would still have
 * to fetch one, so the caller can retry; a miss costs nothing.
 */
export const warmUpcomingSubtitles = async (params: {
  api: Api;
  item: BaseItemDto;
  userId?: string;
  /** Same profile inputs the swap's negotiation uses, so DeliveryUrls agree. */
  deviceProfile: ReturnType<typeof generateDeviceProfile>;
  /** The swap's version; otherwise the server's default version is warmed. */
  mediaSourceId?: string | null;
  /** The tracks and bitrate cap the swap will carry, so both negotiate alike. */
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  maxStreamingBitrate?: number;
}): Promise<boolean> => {
  if (!params.item.Id) return true;
  try {
    // PlaybackInfo returns the DeliveryUrls without opening a session.
    const res = await getStreamUrl({
      api: params.api,
      item: params.item,
      startTimeTicks: 0,
      userId: params.userId,
      audioStreamIndex: params.audioStreamIndex ?? 0,
      subtitleStreamIndex: params.subtitleStreamIndex,
      maxStreamingBitrate: params.maxStreamingBitrate,
      deviceProfile: params.deviceProfile,
      mediaSourceId: params.mediaSourceId ?? undefined,
      // Nothing plays this, so an opened live stream would never be closed.
      autoOpenLiveStream: false,
    });
    if (!res?.mediaSource) return false;
    const outcome = await prefetchExternalSubtitles({
      mediaSource: res.mediaSource,
      item: params.item,
      api: params.api,
      preferredIndex: params.subtitleStreamIndex,
    });
    return outcome.keptRemote.length === 0 && outcome.leftOut.length === 0;
  } catch {
    return false;
  }
};
