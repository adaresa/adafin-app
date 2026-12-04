import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import type { OrientationLock as OrientationLockType } from "expo-screen-orientation";
import type { TFunction } from "i18next";
import { Platform } from "react-native";
import type { Bitrate } from "@/constants/Playback";
import { buildSubtitleStyle } from "@/features/player/subtitleStyle";
import {
  buildAudioMenu,
  buildSubtitleMenu,
  type TrackMenuRow,
} from "@/features/player/trackMenu";
import type {
  NativePlayerConfig,
  NativePlayerStrings,
  NativePlayerTrackMenuItem,
  NativePlayerTrackMenus,
  NativePlayerTrickplay,
} from "@/modules/mpv-player";
// TV-safe wrapper: the native module is absent from TV binaries, so a value
// import of expo-screen-orientation crashes on launch.
import { OrientationLock } from "@/packages/expo-screen-orientation";
import type { DownloadedItem } from "@/providers/Downloads/types";
import type { Settings } from "@/utils/atoms/settings";
import { getActivePlayerType } from "@/utils/atoms/settings";
import {
  type BitrateRequest,
  liveTvBitrateRequest,
  PLAYBACK_BITRATES,
  toBitrateRequest,
  toNativeQualityIndex,
  withDefaultBitrate,
} from "@/utils/bitrate";
import {
  getJellyfinHeaders,
  getJellyfinHeadersForUrl,
  hasHeaders,
} from "@/utils/customHeaders";
import { withAcceptLanguageForUrl } from "@/utils/jellyfin/acceptLanguage";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { resolveMaxStreamingBitrate } from "@/utils/jellyfin/maxStreamingBitrate";
import { getStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import {
  getPlayMethod,
  type PlayMethod,
  parseTranscodeReasons,
} from "@/utils/jellyfin/playMethod";
import {
  getExternalSubtitleUrl,
  getMpvAudioId,
} from "@/utils/jellyfin/subtitleUtils";
import { streamLanguageName } from "@/utils/jellyfin/trackLabel";
import { writeErrorLog } from "@/utils/log";
import { COMMON_SUBTITLE_LANGUAGES } from "@/utils/opensubtitles/api";
import { generateDeviceProfile } from "@/utils/profiles/native";
import { SEGMENT_SKIP_KEY, SEGMENT_SKIPPED_KEY } from "@/utils/segments";
import {
  getDisplayVideoDimensions,
  getEffectiveSubtitleMarginY,
  getSubtitleBaseScaleMultiplier,
} from "@/utils/subtitles";
import { ticksToSeconds } from "@/utils/time";
import { getTrickplayInfo, trickplaySheetUrl } from "@/utils/trickplay";
import { linkCachedSubtitleDeliveryUrls } from "./externalSubtitles";
import type { PlayRequest } from "./playRequest";
import { resolveTrackIndexes } from "./resolveTrackIndexes";

export interface NativePlayerStreamSeed {
  url: string;
  sessionId: string;
  mediaSource: MediaSourceInfo;
  requiredHttpHeaders?: Record<string, string>;
}

/** Session state for reporting, re-negotiation and next-episode carry-over. */
export interface NativePlayerSessionSeed {
  item: BaseItemDto;
  offline: boolean;
  downloadedItem: DownloadedItem | null;
  stream: NativePlayerStreamSeed;
  mediaSourceId?: string;
  /** Kept as Auto; the next item re-measures once the detection is stale. */
  bitrateValue: BitrateRequest;
  /** Cap asked at (Auto's measure), reused by a same-quality re-negotiation. */
  maxStreamingBitrate?: number;
  audioIndex?: number;
  subtitleIndex: number;
  startTicks: number;
  playMethod: PlayMethod;
  /** ExoPlayer sidecars to side-load after start, index → remote URL. */
  subtitleDelivery: { remoteUrls: Record<number, string> };
}

export const buildNativePlayerStrings = (
  t: TFunction,
): NativePlayerStrings => ({
  skipIntro: t(SEGMENT_SKIP_KEY.Intro),
  skipCredits: t(SEGMENT_SKIP_KEY.Outro),
  skipRecap: t(SEGMENT_SKIP_KEY.Recap),
  skipCommercial: t(SEGMENT_SKIP_KEY.Commercial),
  skipPreview: t(SEGMENT_SKIP_KEY.Preview),
  // Whole sentences, not a template: the grammar agrees with the noun.
  segmentSkippedIntro: t(SEGMENT_SKIPPED_KEY.Intro),
  segmentSkippedOutro: t(SEGMENT_SKIPPED_KEY.Outro),
  segmentSkippedRecap: t(SEGMENT_SKIPPED_KEY.Recap),
  segmentSkippedCommercial: t(SEGMENT_SKIPPED_KEY.Commercial),
  segmentSkippedPreview: t(SEGMENT_SKIPPED_KEY.Preview),
  nextEpisode: t("player.next_episode"),
  playNow: t("common.play"),
  cancel: t("common.cancel"),
  episodes: t("common.episodes"),
  speed: t("player.menu.speed"),
  audio: t("player.menu.audio"),
  subtitles: t("player.menu.subtitles"),
  chapters: t("chapters.title"),
  technicalInfo: t("player.menu.show_technical_info"),
  playbackError: t("player.error"),
  close: t("common.close"),
  reset: t("library.filters.reset"),
  off: t("common.none"),
  quality: t("player.menu.quality"),
  subtitleSize: t("player.menu.subtitle_scale"),
  zoomToFill: t("player.zoom_to_fill"),
  subtitleSync: t("player.subtitle_sync"),
  audioSync: t("player.audio_sync"),
  volumeBoost: t("player.volume_boost"),
  dialogueBoost: t("player.dialogue_boost"),
  monoAudio: t("player.mono_audio"),
  rotate: t("player.rotate"),
  lockControls: t("player.lock_controls"),
  sleepTimer: t("player.sleep_timer"),
  sleepTimerOff: t("player.sleep_timer_off"),
  searchSubtitles: t("player.search_subtitles"),
  searchFailed: t("player.search_failed"),
  noSubtitlesFound: t("player.no_subtitles_found"),
  nowPlaying: t("player.now_playing"),
  unlock: t("player.unlock"),
  stillWatching: t("player.still_watching"),
  continueWatching: t("player.continue_watching"),
  goBack: t("player.go_back"),
  // Native substitutes %TIME%, appending it when a translation lacks it.
  endsAt: t("player.ends_at", { time: "%TIME%" }),
  // TV Menu exit confirmation; native substitutes %TITLE%.
  stop: t("common.stop"),
  stopPlayback: t("player.stopPlayback"),
  stopPlayingTitle: t("player.stopPlayingTitle", { title: "%TITLE%" }),
  stopPlayingConfirm: t("player.stopPlayingConfirm"),
});

// Params are deep-linkable, so only a whole non-negative tick count is trusted.
const resolveStartTicks = (
  raw: number | undefined,
  item: BaseItemDto,
): number => {
  if (raw !== undefined && Number.isInteger(raw) && raw >= 0) return raw;
  return item.UserData?.PlaybackPositionTicks ?? 0;
};

const mapOrientationLock = (
  lock: OrientationLockType | undefined,
): "landscape" | "none" => {
  switch (lock) {
    case OrientationLock.PORTRAIT:
    case OrientationLock.PORTRAIT_UP:
    case OrientationLock.PORTRAIT_DOWN:
    case OrientationLock.DEFAULT:
    case OrientationLock.ALL:
      return "none";
    default:
      // Landscape variants and unset: video defaults to landscape.
      return "landscape";
  }
};

/** Mirror of hooks/usePlaybackSpeed.ts (media > series > default). */
const resolveInitialPlaybackSpeed = (
  item: BaseItemDto,
  settings: Settings,
): number => {
  let speed = settings.defaultPlaybackSpeed;
  if (item.SeriesId && settings.playbackSpeedPerShow[item.SeriesId]) {
    speed = settings.playbackSpeedPerShow[item.SeriesId];
  }
  if (item.Id && settings.playbackSpeedPerMedia[item.Id] !== undefined) {
    speed = settings.playbackSpeedPerMedia[item.Id];
  }
  return speed ?? 1.0;
};

const toFileUri = (path: string): string =>
  path.startsWith("/") ? `file://${path}` : path;

/** Trickplay with full per-sheet URLs, so native needs no templating. */
export const buildTrickplayDescriptor = (
  item: BaseItemDto,
  options: {
    api: Api | null;
    offline: boolean;
    downloadedItem: DownloadedItem | null;
    /** The playing version; its thumbnails differ from the primary's. */
    mediaSourceId?: string | null;
  },
): NativePlayerTrickplay | undefined => {
  const info = getTrickplayInfo(item, options.mediaSourceId);
  if (!info) return undefined;
  const { Interval, TileWidth, TileHeight, Width, Height } = info.data;
  if (!Interval || !TileWidth || !TileHeight || !Width || !Height) {
    return undefined;
  }

  const sheetUrls: string[] = [];
  for (let index = 0; index < info.totalImageSheets; index++) {
    if (options.offline && options.downloadedItem?.trickPlayData?.path) {
      sheetUrls.push(
        toFileUri(`${options.downloadedItem.trickPlayData.path}${index}.jpg`),
      );
    } else if (options.api && item.Id) {
      sheetUrls.push(
        trickplaySheetUrl(
          options.api,
          item.Id,
          info.resolution,
          index,
          info.sourceId,
        ),
      );
    }
  }
  if (sheetUrls.length === 0) return undefined;

  return {
    intervalMs: Interval,
    tileCols: TileWidth,
    tileRows: TileHeight,
    thumbWidth: Width,
    thumbHeight: Height,
    sheetUrls,
    // Undefined offline: file:// sheet URIs match no server.
    headers: getJellyfinHeadersForUrl(sheetUrls[0], options.api?.basePath),
  };
};

// ISO 639-2/T → /B: Jellyfin sends /T ("fra"), the picker and OpenSubtitles
// use /B ("fre"). ron maps to the app list's "rom", not the standard "rum".
const ISO_639_2_T_TO_B: Record<string, string> = {
  bod: "tib",
  ces: "cze",
  cym: "wel",
  deu: "ger",
  ell: "gre",
  eus: "baq",
  fas: "per",
  fra: "fre",
  hye: "arm",
  isl: "ice",
  kat: "geo",
  mkd: "mac",
  mri: "mao",
  msa: "may",
  mya: "bur",
  nld: "dut",
  ron: "rom",
  slk: "slo",
  sqi: "alb",
  zho: "chi",
};

const nativeLabel = (s: MediaStream) =>
  s.DisplayTitle || streamLanguageName(s) || `#${s.Index}`;

export const buildTrackMenus = (options: {
  mediaSource: MediaSourceInfo;
  audioIndex: number | undefined;
  subtitleIndex: number;
  offline: boolean;
  downloadedItem: DownloadedItem | null;
  offLabel: string;
  /** Localized tag for the original-language audio track. */
  originalLabel: string;
  qualityLabel: (bitrate: Bitrate) => string;
  bitrateValue: BitrateRequest;
  /** Client-side downloaded sidecar subtitle, listed after the server tracks. */
  localSubtitle?: { label: string; selected: boolean };
}): NativePlayerTrackMenus => {
  const isTranscoding = Boolean(options.mediaSource.TranscodingUrl);
  const streams = options.mediaSource.MediaStreams ?? [];

  // A transcoded download holds only the audio track encoded into it.
  const offlineTranscoded =
    options.offline && options.downloadedItem?.userData?.isTranscoded === true;

  const toMenuItem = (row: TrackMenuRow): NativePlayerTrackMenuItem => ({
    label: row.label,
    jellyfinIndex: row.index,
    selected: row.selected,
    requiresReload: row.requiresReload,
  });

  const subtitleItems: NativePlayerTrackMenuItem[] = buildSubtitleMenu(
    streams,
    {
      selectedIndex: options.subtitleIndex,
      offLabel: options.offLabel,
      isTranscoding,
      formatLabel: nativeLabel,
      localSubs: options.localSubtitle
        ? // At most one sidecar (position 0); selection returns as an index, so
          // the path is unused.
          [{ name: options.localSubtitle.label, filePath: "" }]
        : undefined,
    },
  ).map(toMenuItem);

  const audioItems: NativePlayerTrackMenuItem[] = buildAudioMenu(streams, {
    selectedIndex: options.audioIndex,
    isTranscoding,
    offlineTranscoded,
    formatLabel: nativeLabel,
    originalLabel: options.originalLabel,
  }).map(toMenuItem);

  // Online only; every quality change re-negotiates the stream.
  const qualityItems: NativePlayerTrackMenuItem[] = options.offline
    ? []
    : PLAYBACK_BITRATES.map((bitrate) => {
        const index = toNativeQualityIndex(toBitrateRequest(bitrate));
        return {
          label: options.qualityLabel(bitrate),
          jellyfinIndex: index,
          selected: index === toNativeQualityIndex(options.bitrateValue),
          requiresReload: true,
        };
      });

  return { subtitles: subtitleItems, audio: audioItems, quality: qualityItems };
};

const buildMetadata = (item: BaseItemDto, api: Api | null) => {
  const isEpisode = item.Type === "Episode";
  let subtitle: string | undefined;
  if (isEpisode) {
    const epNumber =
      item.ParentIndexNumber !== undefined && item.IndexNumber !== undefined
        ? `S${item.ParentIndexNumber}E${item.IndexNumber}`
        : undefined;
    subtitle = [item.SeriesName, epNumber].filter(Boolean).join(" · ");
  } else if (item.ProductionYear) {
    subtitle = String(item.ProductionYear);
  }

  const artworkUri = getItemImageUrl(api, item, "primary", {
    width: 500,
    pixels: true,
  });

  return {
    itemId: item.Id ?? undefined,
    title: item.Name ?? undefined,
    subtitle: subtitle || undefined,
    artworkUri: artworkUri ?? undefined,
    // Fetched natively for the Control Center, so it needs the headers too.
    artworkHeaders: getJellyfinHeadersForUrl(artworkUri, api?.basePath),
    isEpisode,
  };
};

/** Segments, next episode and episode list arrive later via update* calls. */
export async function buildNativePlayerConfig(params: {
  api: Api | null;
  userId: string | undefined;
  settings: Settings;
  subtitleSizeLocked?: boolean;
  req: PlayRequest;
  getDownloadedItemById: (id: string) => DownloadedItem | undefined;
  strings: NativePlayerStrings;
  /** Original-language audio tag; track labels are finished in JS. */
  originalLabel: string;
  qualityLabel: (bitrate: Bitrate) => string;
  /** Skip the item refetch when the caller already has it (episode switch). */
  item?: BaseItemDto;
  /** Same-quality re-negotiation cap: the old stream still loads, skewing Auto. */
  maxStreamingBitrate?: { value: number | undefined };
  /** A swap's outgoing stream still plays: Auto keeps its earlier measure. */
  linkInUse?: boolean;
}): Promise<{
  config: NativePlayerConfig;
  seed: NativePlayerSessionSeed;
} | null> {
  const { api, userId, settings, req, strings } = params;
  const offline = req.offline;

  let item = params.item ?? null;
  let downloadedItem: DownloadedItem | null = null;
  if (offline) {
    downloadedItem = params.getDownloadedItemById(req.itemId) ?? null;
    if (!item) item = (downloadedItem?.item as BaseItemDto) ?? null;
    if (!downloadedItem) return null;
  } else if (!item) {
    if (!api) return null;
    const res = await getLibraryApi(api).getItem({
      itemId: req.itemId,
      userId,
    });
    item = res.data;
  }
  if (!item?.Id) return null;

  const startTicks = resolveStartTicks(req.playbackPositionTicks, item);
  // Bare requests (top shelf, Play commands) would otherwise get the server's
  // defaults, skipping per-series memory and language preferences.
  const { audioIndex, subtitleIndex } = resolveTrackIndexes({
    item,
    settings,
    offline,
    downloaded: downloadedItem?.userData,
    requested: {
      audioIndex: req.audioIndex,
      subtitleIndex: req.subtitleIndex,
      mediaSourceId: req.mediaSourceId,
    },
  });
  // No quality named → the default, except Live TV, which plays uncapped.
  const bitrateValue = withDefaultBitrate(
    liveTvBitrateRequest(item, req.bitrateValue),
    settings.defaultBitrate,
  );
  // Device profile and config must agree on the engine.
  const engine = getActivePlayerType(settings);

  let stream: NativePlayerStreamSeed;
  let subtitleRemoteUrls: Record<number, string> = {};
  let maxStreamingBitrate: number | undefined;
  if (offline && downloadedItem) {
    stream = {
      url: downloadedItem.videoFilePath,
      sessionId: "",
      mediaSource: downloadedItem.mediaSource,
    };
  } else {
    if (!api || !userId) return null;
    maxStreamingBitrate = params.maxStreamingBitrate
      ? params.maxStreamingBitrate.value
      : await resolveMaxStreamingBitrate(
          api,
          bitrateValue,
          autoBitrateOptions(settings),
          { linkInUse: params.linkInUse === true },
        );
    const res = await getStreamUrl({
      api,
      item,
      startTimeTicks: startTicks,
      userId,
      audioStreamIndex: audioIndex,
      maxStreamingBitrate,
      mediaSourceId: req.mediaSourceId,
      subtitleStreamIndex: subtitleIndex,
      deviceProfile: generateDeviceProfile({
        player: engine,
        audioMode: settings.audioTranscodeMode,
      }),
    });
    if (!res?.url || !res.mediaSource || !res.sessionId) return null;
    stream = {
      url: res.url,
      sessionId: res.sessionId,
      mediaSource: res.mediaSource,
      requiredHttpHeaders: res.requiredHttpHeaders,
    };

    // ExoPlayer only: a sidecar it fetches itself over a slow path wedges its
    // pipeline. Link cached sidecars now, strip remote URLs, and let the
    // coordinator side-load the rest after start. mpv loads each sidecar on its
    // own thread, so a slow one delays only that track.
    if (engine === "exoplayer") {
      try {
        subtitleRemoteUrls = linkCachedSubtitleDeliveryUrls({
          mediaSource: res.mediaSource,
          item,
          api,
        });
      } catch (error) {
        // Subtitles are optional: play without sidecars rather than not at all.
        writeErrorLog("NativePlayer subtitle linking failed", error);
      }
    }
  }

  const mediaSource = stream.mediaSource;
  const isTranscoding = Boolean(mediaSource.TranscodingUrl);
  const playMethod = getPlayMethod(stream, offline);

  const externalSubs = mediaSource.MediaStreams?.filter(
    (s) => s.Type === "Subtitle" && s.DeliveryMethod === "External",
  )
    .map((s) => getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }))
    .filter((u): u is string => !!u);

  const initialAudioId = getMpvAudioId(mediaSource, audioIndex, isTranscoding);
  const videoStream = mediaSource.MediaStreams?.find((s) => s.Type === "Video");
  const videoDimensions = getDisplayVideoDimensions(
    videoStream?.Width,
    videoStream?.Height,
    videoStream?.Rotation,
  );

  let headers: Record<string, string> | undefined;
  if (!offline) {
    const built: Record<string, string> = {};
    const isRemoteStream =
      mediaSource.IsRemote && mediaSource.Protocol === "Http";
    if (api?.accessToken && !isRemoteStream) {
      built.Authorization = `MediaBrowser Token="${api.accessToken}"`;
    }
    // Only when the stream comes from the server: MPV sends headers with every
    // request, so a remote stream would leak them.
    Object.assign(
      built,
      getJellyfinHeadersForUrl(stream.url, api?.basePath) ?? {},
    );
    if (stream.requiredHttpHeaders) {
      Object.assign(built, stream.requiredHttpHeaders);
    }
    // Last, so a custom or required header of the same name is kept as is.
    const withLanguage = withAcceptLanguageForUrl(
      built,
      stream.url,
      api?.basePath,
    );
    if (Object.keys(withLanguage).length > 0) headers = withLanguage;
  }

  const config: NativePlayerConfig = {
    stream: {
      url: stream.url,
      headers,
      externalSubtitles:
        externalSubs && externalSubs.length > 0 ? externalSubs : undefined,
      startPositionSec: ticksToSeconds(startTicks),
      autoplay: true,
      initialAudioMpvId: initialAudioId,
      playMethod,
      transcodeReasons: parseTranscodeReasons(mediaSource.TranscodingUrl),
      // MPV-only: ExoPlayer sizes its own LoadControl and hides these settings.
      cacheConfig:
        engine === "mpv"
          ? {
              enabled: settings.mpvCacheEnabled,
              cacheSeconds: settings.mpvCacheSeconds,
              maxBytes: settings.mpvDemuxerMaxBytes,
              maxBackBytes: settings.mpvDemuxerMaxBackBytes,
            }
          : undefined,
      videoWidth: videoDimensions.width,
      videoHeight: videoDimensions.height,
      // Only when opted in: the native side never reads settings.
      contentFrameRate:
        settings.matchRefreshRate === true
          ? (videoStream?.RealFrameRate ?? undefined)
          : undefined,
    },
    // Ignored by iOS's mpv-only chrome.
    engine,
    // MPV on Android only, like the setting.
    voDriver:
      Platform.OS === "android" && engine === "mpv"
        ? settings.mpvVoDriver
        : undefined,
    metadata: buildMetadata(item, api),
    // Thumbnails are fetched natively; offline URLs are local.
    imageHeaders: offline
      ? undefined
      : (() => {
          const headers = getJellyfinHeaders(api?.basePath);
          return hasHeaders(headers) ? headers : undefined;
        })(),
    chapters:
      item.Chapters?.map((c) => ({
        name: c.Name ?? undefined,
        startSec: ticksToSeconds(c.StartPositionTicks ?? 0),
      })) ?? [],
    trickplay: buildTrickplayDescriptor(item, {
      api,
      offline,
      downloadedItem,
      mediaSourceId: mediaSource.Id,
    }),
    tracks: buildTrackMenus({
      mediaSource,
      audioIndex,
      subtitleIndex,
      offline,
      downloadedItem,
      offLabel: strings.off ?? "None",
      originalLabel: params.originalLabel,
      qualityLabel: params.qualityLabel,
      bitrateValue,
    }),
    subtitleStyle: {
      ...buildSubtitleStyle(settings, {
        scaleLocked: params.subtitleSizeLocked === true,
        marginY:
          settings.subtitleMarginY === undefined
            ? undefined
            : getEffectiveSubtitleMarginY(settings.subtitleMarginY),
      }),
      renderScaleMultiplier:
        Platform.OS === "android"
          ? // Per engine: ExoPlayer's SubtitleView renders larger, so mpv's
            // calibration would oversize it.
            getSubtitleBaseScaleMultiplier(getActivePlayerType(settings))
          : undefined,
    },
    ui: {
      // TV: no orientation, PiP, haptics or volume/brightness (remote/CEC).
      orientationLock: Platform.isTV
        ? "none"
        : mapOrientationLock(settings.defaultVideoOrientation),
      allowPip: !Platform.isTV,
      seekForwardSec: settings.forwardSkipTime,
      seekBackwardSec: settings.rewindSkipTime,
      initialPlaybackSpeed: resolveInitialPlaybackSpeed(item, settings),
      hapticsEnabled: !Platform.isTV && !settings.disableHapticFeedback,
      showVolumeSlider: !Platform.isTV && !settings.hideVolumeSlider,
      showBrightnessSlider: !Platform.isTV && !settings.hideBrightnessSlider,
      // Touch gestures — no equivalent on the Siri remote.
      horizontalSwipeSeekEnabled:
        !Platform.isTV && settings.enableHorizontalSwipeSkip !== false,
      brightnessSwipeEnabled:
        !Platform.isTV && settings.enableLeftSideBrightnessSwipe !== false,
      volumeSwipeEnabled:
        !Platform.isTV && settings.enableRightSideVolumeSwipe !== false,
      holdToSpeedEnabled: !Platform.isTV && settings.enableHoldToSpeed,
      holdToSpeedRate: settings.holdToSpeedRate,
      pinchToZoomEnabled: !Platform.isTV && settings.enablePinchToZoom,
      doubleTapToSeekEnabled: !Platform.isTV && settings.enableDoubleTapToSeek,
      confirmExitEnabled: settings.confirmBeforeStoppingPlayback,
      // Both server and OpenSubtitles search need the network.
      subtitleSearchEnabled: !offline && !!api,
      subtitleSearchLanguages: COMMON_SUBTITLE_LANGUAGES.map((l) => ({
        code: l.code,
        name: l.name,
      })),
      subtitleSearchDefaultLanguage: (() => {
        const raw =
          settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName?.toLowerCase();
        if (!raw) return "eng";
        return ISO_639_2_T_TO_B[raw] ?? raw;
      })(),
      strings,
    },
  };

  return {
    config,
    seed: {
      item,
      offline,
      downloadedItem,
      stream,
      mediaSourceId: req.mediaSourceId ?? mediaSource.Id ?? undefined,
      bitrateValue,
      maxStreamingBitrate,
      audioIndex,
      subtitleIndex,
      startTicks,
      playMethod,
      subtitleDelivery: { remoteUrls: subtitleRemoteUrls },
    },
  };
}
