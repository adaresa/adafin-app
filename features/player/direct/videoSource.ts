import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { MpvVideoSource } from "@/modules";
import type { Settings } from "@/utils/atoms/settings";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { withAcceptLanguageForUrl } from "@/utils/jellyfin/acceptLanguage";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import {
  getExternalSubtitleUrl,
  getMpvAudioId,
} from "@/utils/jellyfin/subtitleUtils";
import { ticksToSeconds } from "@/utils/time";
import type { DirectStream } from "./useDirectPlayerMedia";

export const buildVideoSource = ({
  stream,
  startTicks,
  api,
  audioIndex,
  offline,
  settings,
  autoplay = true,
}: {
  stream: DirectStream;
  startTicks: number;
  api: Api | null;
  audioIndex: number | undefined;
  offline: boolean;
  /** False in a group, which says when to start. */
  autoplay?: boolean;
  settings: Pick<
    Settings,
    | "mpvCacheEnabled"
    | "mpvCacheSeconds"
    | "mpvDemuxerMaxBytes"
    | "mpvDemuxerMaxBackBytes"
    | "mpvVoDriver"
  >;
}): MpvVideoSource => {
  const { mediaSource } = stream;
  const externalSubs = mediaSource?.MediaStreams?.filter(
    (s) => s.Type === "Subtitle" && s.DeliveryMethod === "External",
  )
    .map((s) => getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }))
    .filter((u): u is string => !!u);

  const source: MpvVideoSource = {
    url: stream.url,
    startPosition: ticksToSeconds(startTicks),
    autoplay,
    // Subtitles are selected once the engine lists its tracks (onTracksReady).
    initialAudioId: getMpvAudioId(
      mediaSource,
      audioIndex,
      Boolean(mediaSource?.TranscodingUrl),
    ),
    cacheConfig: {
      enabled: settings.mpvCacheEnabled,
      cacheSeconds: settings.mpvCacheSeconds,
      maxBytes: settings.mpvDemuxerMaxBytes,
      maxBackBytes: settings.mpvDemuxerMaxBackBytes,
    },
    voDriver: settings.mpvVoDriver,
  };
  if (externalSubs && externalSubs.length > 0) {
    source.externalSubtitles = externalSubs;
  }
  if (offline) return source;

  const headers: Record<string, string> = {};
  const isRemoteStream =
    mediaSource?.IsRemote && mediaSource?.Protocol === "Http";
  if (api?.accessToken && !isRemoteStream) {
    headers.Authorization = `MediaBrowser Token="${api.accessToken}"`;
  }
  // mpv sends its headers with every request: the proxy's only to the server.
  Object.assign(
    headers,
    getJellyfinHeadersForUrl(stream.url, api?.basePath) ?? {},
  );
  // For whoever fetches the source: the server, unless the player streams its
  // own Path (remote and not transcoded).
  if (
    isRemoteStream &&
    !mediaSource?.TranscodingUrl &&
    stream.requiredHttpHeaders
  ) {
    Object.assign(headers, stream.requiredHttpHeaders);
  }
  // Last, so a custom or required header of the same name is kept.
  const withLanguage = withAcceptLanguageForUrl(
    headers,
    stream.url,
    api?.basePath,
  );
  if (Object.keys(withLanguage).length > 0) source.headers = withLanguage;
  return source;
};

export const buildNowPlayingMetadata = (item: BaseItemDto, api: Api) => {
  const artworkUri = getItemImageUrl(api, item, "primary", {
    width: 500,
    pixels: true,
  });
  return {
    title: item.Name || "",
    artist:
      item.Type === "Episode" ? item.SeriesName || "" : item.AlbumArtist || "",
    albumTitle:
      item.Type === "Episode" && item.SeasonName ? item.SeasonName : undefined,
    artworkUri: artworkUri || undefined,
    artworkHeaders: getJellyfinHeadersForUrl(artworkUri, api.basePath),
  };
};
