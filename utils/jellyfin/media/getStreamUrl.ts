import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  DeviceProfile,
  MediaSourceInfo,
  PlaybackInfoDto,
  SubtitleDeliveryMethod,
} from "@jellyfin/sdk/lib/generated-client/models";
import { BaseItemKind } from "@jellyfin/sdk/lib/generated-client/models/base-item-kind";
import { getLibraryApi, getMediaInfoApi } from "@jellyfin/sdk/lib/utils/api";
import { redactCredentials } from "@/utils/redactCredentials";
import { markExpectedError } from "../../errors";
import { generateDownloadProfile } from "../../profiles/download";
import type { AudioTranscodeModeType, PlayerType } from "../../profiles/native";
import { isLiveTvItem } from "./isLiveTvItem";
import { isPlayableItem } from "./isPlayableItem";

interface StreamResult {
  url: string;
  sessionId: string | null;
  mediaSource: MediaSourceInfo | undefined;
  requiredHttpHeaders?: Record<string, string>;
}

/** The SDK DTO lacks the `isPlayback` flag the requests send. */
type PlaybackInfoRequest = PlaybackInfoDto & {
  isPlayback: boolean;
};

const getPlaybackUrl = (
  api: Api,
  itemId: string,
  mediaSource: MediaSourceInfo | undefined,
  params: {
    subtitleStreamIndex?: number;
    audioStreamIndex?: number;
    deviceId?: string | null;
    startTimeTicks?: number;
    maxStreamingBitrate?: number;
    userId: string;
    playSessionId?: string | null;
    liveStreamId?: string | null;
  },
): string => {
  let transcodeUrl = mediaSource?.TranscodingUrl;

  // No SDK builder for the negotiated URI: keep its query, bar the subtitle
  // method, which playback switches to HLS.
  if (transcodeUrl) {
    if (params.subtitleStreamIndex === -1) {
      transcodeUrl = transcodeUrl.replace(
        "SubtitleMethod=Encode",
        "SubtitleMethod=Hls",
      );
    }

    console.log("Video is being transcoded:", redactCredentials(transcodeUrl));
    return `${api.basePath}${transcodeUrl}`;
  }

  // External streams (live TV) carry their URL in Path.
  if (
    mediaSource?.IsRemote &&
    mediaSource?.Protocol === "Http" &&
    mediaSource?.Path
  ) {
    // Not the URL itself: an external stream's credentials can sit in its
    // userinfo or its path, which redactCredentials does not cover.
    console.log("Video is remote stream, using its direct Path");
    return mediaSource.Path;
  }

  // The real container matters for live TV, which may be ts/hls.
  const container = mediaSource?.Container || "mp4";
  const streamParams = new URLSearchParams({
    static: "true",
    container,
    mediaSourceId: mediaSource?.Id || "",
    subtitleStreamIndex: params.subtitleStreamIndex?.toString() || "",
    audioStreamIndex: params.audioStreamIndex?.toString() || "",
    deviceId: params.deviceId || api.deviceInfo.id,
    ApiKey: api.accessToken,
    startTimeTicks: params.startTimeTicks?.toString() || "0",
    maxStreamingBitrate: params.maxStreamingBitrate?.toString() || "",
    userId: params.userId,
  });

  if (params.playSessionId) {
    streamParams.append("playSessionId", params.playSessionId);
  }
  // Without it Jellyfin doesn't use the opened live stream and answers 400.
  if (params.liveStreamId) {
    streamParams.append("liveStreamId", params.liveStreamId);
  }

  // SDK video endpoints fetch the file; native players need a URL carrying
  // the negotiated resume, stream-selection and authentication parameters.
  const directPlayUrl = api.getUri(`/Videos/${itemId}/stream`, streamParams);

  console.log(
    "Video is being direct played:",
    redactCredentials(directPlayUrl),
  );
  return directPlayUrl;
};

/**
 * Jellyfin embeds every text track it could convert to an Embed format, but a
 * direct play converts nothing: the track stays as it is in the file. A profile
 * that limits Embed to a container (ExoPlayer's) lists all the formats its
 * player reads there, so the other ones go back to the sidecar the server
 * serves without that Embed entry. mpv's entries have no container: it reads
 * them all.
 */
const withSidecarsForUnreadTracks = (
  mediaSource: MediaSourceInfo,
  deviceProfile: DeviceProfile,
  itemId: string,
  accessToken: string,
): MediaSourceInfo => {
  const embedded = (deviceProfile.SubtitleProfiles ?? []).filter(
    (profile) => profile.Method === "Embed",
  );
  if (!embedded.length || embedded.some((profile) => !profile.Container)) {
    return mediaSource;
  }
  return {
    ...mediaSource,
    MediaStreams: mediaSource.MediaStreams?.map((stream) =>
      stream.DeliveryMethod !== "Embed" ||
      embedded.some((profile) => profile.Format === stream.Codec?.toLowerCase())
        ? stream
        : {
            ...stream,
            DeliveryMethod: "External" as SubtitleDeliveryMethod,
            DeliveryUrl: `/Videos/${itemId}/${mediaSource.Id}/Subtitles/${stream.Index}/0/Stream.srt?ApiKey=${accessToken}`,
          },
    ),
  };
};

/**
 * The source as its original file holds it. When the server planned a transcode it cannot offer
 * (an account that may not transcode), the answer has neither direct play nor a TranscodingUrl:
 * the original file plays, yet its subtitles are labelled for the planned transcode. mpv reads
 * every format from the container, so those inside the file are Embed. ExoPlayer reads only
 * some, which its own profile already says.
 */
const asOriginalFile = (
  mediaSource: MediaSourceInfo,
  player: PlayerType,
): MediaSourceInfo => {
  if (
    mediaSource.TranscodingUrl ||
    mediaSource.SupportsDirectPlay !== false ||
    player !== "mpv"
  ) {
    return mediaSource;
  }
  return {
    ...mediaSource,
    MediaStreams: mediaSource.MediaStreams?.map((stream) =>
      stream.Type === "Subtitle" && !stream.IsExternal
        ? {
            ...stream,
            DeliveryMethod: "Embed" as SubtitleDeliveryMethod,
            DeliveryUrl: undefined,
          }
        : stream,
    ),
  };
};

const getDownloadUrl = (
  api: Api,
  mediaSource: MediaSourceInfo,
  sessionId: string | null | undefined,
): StreamResult => {
  if (!mediaSource.TranscodingUrl) {
    return {
      url: getLibraryApi(api).getDownloadUrl({ itemId: mediaSource.Id! }),
      sessionId: sessionId || null,
      // Downloads play in mpv.
      mediaSource: asOriginalFile(mediaSource, "mpv"),
    };
  }

  return {
    // Unlike playback, downloads must use the negotiated subtitle method verbatim.
    url: `${api.basePath}${mediaSource.TranscodingUrl}`,
    sessionId: sessionId || null,
    mediaSource,
  };
};

export const getStreamUrl = async ({
  api,
  item,
  userId,
  startTimeTicks = 0,
  maxStreamingBitrate,
  playSessionId,
  deviceProfile,
  player,
  audioStreamIndex = 0,
  subtitleStreamIndex = undefined,
  mediaSourceId,
  deviceId,
  autoOpenLiveStream = true,
}: {
  api: Api | null | undefined;
  item: BaseItemDto | null | undefined;
  userId: string | null | undefined;
  startTimeTicks: number;
  maxStreamingBitrate?: number;
  playSessionId?: string | null;
  deviceProfile: DeviceProfile;
  /** The engine the profile was made for. */
  player: PlayerType;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  height?: number;
  mediaSourceId?: string | null;
  deviceId?: string | null;
  /**
   * Off for a negotiation that plays nothing (the next-episode subtitle warm):
   * a source that needs opening would be opened and never closed.
   */
  autoOpenLiveStream?: boolean;
}): Promise<{
  url: string | null;
  sessionId: string | null;
  mediaSource: MediaSourceInfo | undefined;
  requiredHttpHeaders?: Record<string, string>;
} | null> => {
  if (!api || !userId || !item?.Id) {
    console.warn("Missing required parameters for getStreamUrl");
    return null;
  }

  // The last place an item with no stream can be stopped, whatever route it
  // took; the server would answer 400.
  if (!isPlayableItem(item)) {
    throw markExpectedError(
      new Error(`Item of type ${item.Type ?? "unknown"} cannot be played`),
    );
  }

  let mediaSource: MediaSourceInfo | undefined;
  let sessionId: string | null | undefined;

  // Live TV needs this.
  if (item.Type === BaseItemKind.Program) {
    console.log("Item is of type program...");
    const res = await getMediaInfoApi(api).getPostedPlaybackInfo(
      {
        userId,
        itemId: item.ChannelId!,
        startTimeTicks: 0,
        autoOpenLiveStream: true,
        maxStreamingBitrate,
        audioStreamIndex,
        playbackInfoDto: {
          DeviceProfile: deviceProfile,
        },
      },
      {
        params: {
          isPlayback: true,
        },
      },
    );

    sessionId = res.data.PlaySessionId || null;
    mediaSource = res.data.MediaSources?.[0];
    if (!mediaSource) {
      // The server's negotiation outcome, not an app defect.
      throw markExpectedError(
        new Error(
          `PlaybackInfo returned no media source for live channel (${res.data.ErrorCode ?? "no ErrorCode"})`,
        ),
      );
    }
    mediaSource = asOriginalFile(mediaSource, player);
    const url = getPlaybackUrl(api, item.ChannelId!, mediaSource, {
      subtitleStreamIndex,
      audioStreamIndex,
      deviceId,
      startTimeTicks: 0,
      maxStreamingBitrate,
      userId,
      playSessionId: sessionId,
      liveStreamId: mediaSource.LiveStreamId,
    });

    return {
      url,
      sessionId: sessionId || null,
      mediaSource,
      requiredHttpHeaders: mediaSource?.RequiredHttpHeaders as
        | Record<string, string>
        | undefined,
    };
  }

  const playbackInfoDto: PlaybackInfoRequest = {
    UserId: userId,
    DeviceProfile: deviceProfile,
    SubtitleStreamIndex: subtitleStreamIndex,
    StartTimeTicks: startTimeTicks,
    isPlayback: true,
    AutoOpenLiveStream: autoOpenLiveStream,
    MaxStreamingBitrate: maxStreamingBitrate,
    AudioStreamIndex: audioStreamIndex,
    // Jellyfin ignores the tracks unless their source is named, and a play from
    // Home names none: the tracks were then read from the first.
    MediaSourceId:
      mediaSourceId ||
      (isLiveTvItem(item) ? undefined : item.MediaSources?.[0]?.Id),
  };
  const res = await getMediaInfoApi(api).getPostedPlaybackInfo({
    itemId: item.Id,
    playbackInfoDto,
  });

  if (res.status !== 200) {
    console.error("Error getting playback info:", res.status, res.statusText);
  }

  sessionId = res.data.PlaySessionId || null;
  mediaSource = res.data.MediaSources?.[0];

  // Negotiation failures are a 200 with an ErrorCode and no MediaSources;
  // fail here, where the reason is known, as the server's outcome.
  if (!mediaSource) {
    throw markExpectedError(
      new Error(
        `PlaybackInfo returned no media source (${res.data.ErrorCode ?? "no ErrorCode"})`,
      ),
    );
  }

  mediaSource = asOriginalFile(mediaSource, player);

  mediaSource = withSidecarsForUnreadTracks(
    mediaSource,
    deviceProfile,
    item.Id,
    api.accessToken,
  );

  const url = getPlaybackUrl(api, item.Id!, mediaSource, {
    subtitleStreamIndex,
    audioStreamIndex,
    deviceId,
    startTimeTicks,
    maxStreamingBitrate,
    userId,
    playSessionId: playSessionId || undefined,
    liveStreamId: mediaSource.LiveStreamId,
  });

  return {
    url,
    sessionId: sessionId || null,
    mediaSource,
    requiredHttpHeaders: mediaSource?.RequiredHttpHeaders as
      | Record<string, string>
      | undefined,
  };
};

export const getDownloadStreamUrl = async ({
  api,
  item,
  userId,
  maxStreamingBitrate,
  audioStreamIndex = 0,
  subtitleStreamIndex = undefined,
  mediaSourceId,
  audioMode = "auto",
}: {
  api: Api | null | undefined;
  item: BaseItemDto | null | undefined;
  userId: string | null | undefined;
  maxStreamingBitrate?: number;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  mediaSourceId?: string | null;
  audioMode?: AudioTranscodeModeType;
}): Promise<{
  url: string | null;
  sessionId: string | null;
  mediaSource: MediaSourceInfo | undefined;
} | null> => {
  if (!api || !userId || !item?.Id) {
    console.warn("Missing required parameters for getStreamUrl");
    return null;
  }

  const playbackInfoDto: PlaybackInfoRequest = {
    UserId: userId,
    DeviceProfile: generateDownloadProfile(audioMode),
    SubtitleStreamIndex: subtitleStreamIndex,
    StartTimeTicks: 0,
    isPlayback: true,
    AutoOpenLiveStream: true,
    MaxStreamingBitrate: maxStreamingBitrate,
    AudioStreamIndex: audioStreamIndex,
    MediaSourceId: mediaSourceId,
  };
  const res = await getMediaInfoApi(api).getPostedPlaybackInfo({
    itemId: item.Id,
    playbackInfoDto,
  });

  if (res.status !== 200) {
    console.error("Error getting playback info:", res.status, res.statusText);
  }

  const sessionId = res.data.PlaySessionId || null;
  const mediaSource = res.data.MediaSources?.[0];
  if (!mediaSource) {
    console.warn("No media source offered for download");
    return null;
  }

  return getDownloadUrl(api, mediaSource, sessionId);
};
