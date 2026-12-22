/**
 * The download sheet's start, for smart downloads and Retry. The item and
 * stream come fresh from the server: a failed start's media source carries
 * local subtitle paths, and its stream URL can have expired.
 */
import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { Paths } from "expo-file-system";
import type { Bitrate } from "@/components/BitrateSelector";
import { MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES } from "@/constants/Manhwa";
import type { Settings } from "@/utils/atoms/settings";
import { estimateDownloadActivitySize } from "@/utils/downloadSize";
import { getDefaultPlaySettings } from "@/utils/jellyfin/getDefaultPlaySettings";
import { getDownloadStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import { defaultDownloadBitrate } from "./quality";

export type StartBackgroundDownload = (
  url: string,
  item: BaseItemDto,
  mediaSource: MediaSourceInfo,
  maxBitrate: Bitrate,
  audioStreamIndex?: number,
  subtitleStreamIndex?: number,
) => Promise<void>;

/** What a retry keeps of the first start; absent, the settings' defaults. */
export interface VideoChoices {
  mediaSourceId?: string | null;
  bitrate: Bitrate;
  audioIndex?: number;
  subtitleIndex?: number;
}

export type VideoStartResult = "started" | "no_url" | "no_space";

export const startVideoDownload = async ({
  api,
  userId,
  settings,
  itemId,
  choices,
  start,
}: {
  api: Api;
  userId: string;
  settings: Settings | null;
  itemId: string;
  choices?: VideoChoices;
  start: StartBackgroundDownload;
}): Promise<VideoStartResult> => {
  // The full item, Chapters included, as a season download stores it.
  const item = (await getLibraryApi(api).getItem({ itemId, userId })).data;
  const defaults = getDefaultPlaySettings(item, settings);
  const bitrate = choices?.bitrate ?? defaultDownloadBitrate(defaults.bitrate);
  const audioIndex = choices ? choices.audioIndex : defaults.audioIndex;
  const subtitleIndex = choices
    ? choices.subtitleIndex
    : defaults.subtitleIndex;
  const details = await getDownloadStreamUrl({
    api,
    item,
    userId,
    mediaSourceId: choices?.mediaSourceId ?? defaults.mediaSource?.Id,
    audioStreamIndex: audioIndex ?? -1,
    subtitleStreamIndex: subtitleIndex ?? -1,
    maxStreamingBitrate: bitrate.value,
    audioMode: settings?.audioTranscodeMode,
  });
  if (!details?.url || !details.mediaSource) return "no_url";
  const size =
    estimateDownloadActivitySize(
      details.mediaSource,
      bitrate.value,
      item.RunTimeTicks,
    ) ??
    details.mediaSource.Size ??
    0;
  if (Paths.availableDiskSpace < size + MANHWA_DOWNLOAD_SPACE_MARGIN_BYTES) {
    return "no_space";
  }
  await start(
    details.url,
    item,
    details.mediaSource,
    bitrate,
    audioIndex,
    subtitleIndex,
  );
  return "started";
};
