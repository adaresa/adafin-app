import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import type {
  generateDeviceProfile,
  PlayerType,
} from "@/utils/profiles/native";
import { prefetchExternalSubtitles } from "./externalSubtitles";

// False when the swap would still have to fetch one, so the caller can retry.
export const warmUpcomingSubtitles = async (params: {
  api: Api;
  item: BaseItemDto;
  userId?: string;
  // The swap's own inputs, so both negotiate the same DeliveryUrls.
  deviceProfile: ReturnType<typeof generateDeviceProfile>;
  player: PlayerType;
  mediaSourceId?: string | null;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  maxStreamingBitrate?: number;
}): Promise<boolean> => {
  if (!params.item.Id) return true;
  try {
    const res = await getStreamUrl({
      api: params.api,
      item: params.item,
      startTimeTicks: 0,
      userId: params.userId,
      audioStreamIndex: params.audioStreamIndex ?? 0,
      subtitleStreamIndex: params.subtitleStreamIndex,
      maxStreamingBitrate: params.maxStreamingBitrate,
      deviceProfile: params.deviceProfile,
      player: params.player,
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
