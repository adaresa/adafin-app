import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto, UserDto } from "@jellyfin/sdk/lib/generated-client";
import type { QueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import type { MutableRefObject } from "react";
import {
  ADAPTIVE_CACHE_TARGET_SECONDS,
  AUTO_BITRATE_VALUE,
} from "@/constants/Bitrate";
import {
  NATIVE_PLAYER_CLOSE_POLL_MS,
  NATIVE_PLAYER_CLOSE_WAIT_MS,
} from "@/constants/Playback";
import type { NativePlayerSessionSeed } from "@/features/player/buildNativePlayerConfig";
import type { NativePlaybackReportQueue } from "@/features/player/playbackReportQueue";
import { isLocalSubtitleIndex } from "@/features/player/subtitleIndex";
import type { buildNativeSyncPlayState } from "@/features/player/syncPlay";
import type { NativeSyncPlayBufferingReporter } from "@/features/player/syncPlayBuffering";
import type { useNetworkStatus } from "@/hooks/useNetworkStatus";
import type { useOrientation } from "@/hooks/useOrientation";
import type { usePlaybackManager } from "@/hooks/usePlaybackManager";
import type {
  SubtitleSearchResult,
  useRemoteSubtitles,
} from "@/hooks/useRemoteSubtitles";
import type { useServerVersion } from "@/hooks/useServerVersion";
import {
  isNativePlayerPresented,
  type NativePlayerDismissReason,
  type NativePlayerSubtitleSearchResult,
  nativePlayerGetSubtitleTracks,
} from "@/modules/mpv-player";
import type { useDownload } from "@/providers/DownloadProvider";
import type { useSyncPlay } from "@/providers/SyncPlayProvider";
import { AdaptiveAuto, streamBitrateOf } from "@/utils/adaptiveAuto";
import type {
  PluginLockableSettings,
  Settings,
  useSettings,
} from "@/utils/atoms/settings";
import {
  type AutoSubtitleState,
  carryAutoSubtitleState,
  INITIAL_AUTO_SUBTITLE_STATE,
} from "@/utils/autoSubtitleOnMute";
import type { BitrateRequest } from "@/utils/bitrate";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { rememberSeriesTrack } from "@/utils/seriesTrackMemory";

/**
 * One presented native-player session. Everything the event handlers read
 * lives here, not in React state, so a tick in flight never sees a stale value.
 */
export interface NativeSession extends NativePlayerSessionSeed {
  isReady: boolean;
  isBuffering: boolean;
  /** Auto adapting the stream it asked for; none for a quality the user picked. */
  adaptive?: AdaptiveAuto;
  /** Looks at a stall while it lasts: the player sends nothing meanwhile. */
  stallWatch?: ReturnType<typeof setInterval>;
  syncPlaylistItemId?: string;
  currentAudioIndex: number | undefined;
  currentSubtitleIndex: number;
  positionMs: number;
  isPlaying: boolean;
  hasPlaybackStarted: boolean;
  /** Dedupe key of the last stop report (sessionId, or item id offline). */
  reportedStopKey: string | null;
  liveStreamReleased: boolean;
  /**
   * Until this stream's onLoad. The engine swaps in place, so the outgoing
   * stream's events can still arrive; state-writing handlers drop them.
   */
  awaitingLoad: boolean;
  /** The cache holds the stream to its end: a swap over it leaves Auto the link. */
  cachedToEnd: boolean;
  /**
   * Set when present/load resolved with this session still current. Only a
   * committed session reports start, final progress and stop: a stop for one
   * the server never saw start would overwrite the resume point. Not
   * `!awaitingLoad`: present() and load() resolve before onLoad.
   */
  committed: boolean;
  lastProgressReportAt: number;
  /** Results of the last remote subtitle search; download taps key into it. */
  subtitleSearchResults: SubtitleSearchResult[] | null;
  /** Only the newest search may push its results. */
  subtitleSearchToken: number;
  /**
   * A client-side sidecar (OpenSubtitles fallback). It exists only on the
   * engine, so while active the reported subtitle index is -1.
   */
  localSubtitle: { path: string; label: string; active: boolean } | null;
  localSubtitleMisses: number;
  /** The device volume at zero, or the player's own mute where volume is invisible. */
  isMuted: boolean;
  autoSubtitle: AutoSubtitleState;
  autoSubtitleWasMuted: boolean;
  /** Sidecar fetches in flight, by stream index: a pick of one waits instead of snapping off. */
  subtitleDeliveryInFlight: number[];
  /**
   * One sidecar download at a time: Jellyfin's first-time extraction races
   * with itself and can serve a corrupt file.
   */
  subtitleDeliveryTail: Promise<void>;
  /** The engine drops sidecar adds before its load lists the tracks. */
  subtitleTracksReady: boolean;
}

type SyncPlay = ReturnType<typeof useSyncPlay>;
type RemoteSubtitles = ReturnType<typeof useRemoteSubtitles>;
type PlaybackManager = ReturnType<typeof usePlaybackManager>;

/** What the provider hands the layers each render: hooks' values and setters. */
export interface NativePlayerEnv {
  t: TFunction;
  queryClient: QueryClient;
  downloads: ReturnType<typeof useDownload>;
  updateSettings: ReturnType<typeof useSettings>["updateSettings"];
  lockOrientation: ReturnType<typeof useOrientation>["lockOrientation"];
  unlockOrientation: ReturnType<typeof useOrientation>["unlockOrientation"];
  revalidateProgressCache: () => void;
  clearLastMessage: () => void;
  setActiveItem: (item: BaseItemDto | null) => void;
  setIsActive: (active: boolean) => void;
  syncBufferingReporter: NativeSyncPlayBufferingReporter;
}

export interface SwapOverrides {
  audioIndex?: number;
  subtitleIndex?: number;
  positionTicks?: number;
  /** A new quality; omitted keeps the current one. */
  bitrateValue?: BitrateRequest;
  /** The cap Auto stepped to, keeping Auto. */
  cap?: { value: number | undefined };
}

/**
 * The refs every layer of the native player reads at call time, so handlers
 * never close over a stale render. One object for the provider's life.
 */
export interface NativePlayerCore {
  env: MutableRefObject<NativePlayerEnv>;
  /**
   * Same-item re-negotiation from the live position. Resolves false when the
   * swap failed; true when it happened or the player closed under it.
   */
  replaceStream: (
    session: NativeSession,
    overrides: SwapOverrides,
  ) => Promise<boolean>;
  sessionRef: MutableRefObject<NativeSession | null>;
  apiRef: MutableRefObject<Api | null>;
  userRef: MutableRefObject<UserDto | null>;
  settingsRef: MutableRefObject<Settings>;
  pluginSettingsRef: MutableRefObject<PluginLockableSettings | undefined>;
  isConnectedRef: MutableRefObject<
    ReturnType<typeof useNetworkStatus>["isConnected"]
  >;
  serverVersionRef: MutableRefObject<ReturnType<typeof useServerVersion>>;
  syncRef: MutableRefObject<SyncPlay>;
  nativeSyncStateRef: MutableRefObject<
    ReturnType<typeof buildNativeSyncPlayState>
  >;
  remoteSubtitlesRef: MutableRefObject<RemoteSubtitles>;
  saveLocalProgressRef: MutableRefObject<
    PlaybackManager["saveLocalPlaybackProgress"]
  >;
  reportRemoteProgressRef: MutableRefObject<
    PlaybackManager["reportRemotePlaybackProgress"]
  >;
  nextItemRef: MutableRefObject<BaseItemDto | null>;
  previousItemRef: MutableRefObject<BaseItemDto | null>;
  reportQueue: NativePlaybackReportQueue;
  /** Per beginSession call: overlapping requests interleave and only the newest commits. */
  playRequestTokenRef: MutableRefObject<number>;
  nativePipRef: MutableRefObject<boolean>;
  /** A measure can end after the provider is gone. */
  aliveRef: MutableRefObject<boolean>;
  /** How the last player closed, for a request that meant to swap into it. */
  lastDismissalRef: MutableRefObject<{
    session: NativeSession;
    reason: NativePlayerDismissReason;
  } | null>;
  /** Sessions whose countdown already advanced. */
  countdownAdvanced: WeakSet<NativeSession>;
  /** Items whose subtitles a warm already started. */
  warmedSubtitleItemIds: Set<string>;
}

export const createNativeSession = (
  seed: NativePlayerSessionSeed,
  syncPlaylistItemId: string | undefined,
): NativeSession => ({
  ...seed,
  isReady: false,
  isBuffering: true,
  syncPlaylistItemId,
  currentAudioIndex: seed.audioIndex,
  currentSubtitleIndex: seed.subtitleIndex,
  positionMs: seed.startTicks / 10_000,
  isPlaying: false,
  hasPlaybackStarted: false,
  reportedStopKey: null,
  liveStreamReleased: false,
  awaitingLoad: true,
  cachedToEnd: false,
  committed: false,
  lastProgressReportAt: 0,
  subtitleSearchResults: null,
  subtitleSearchToken: 0,
  localSubtitle: null,
  localSubtitleMisses: 0,
  isMuted: false,
  autoSubtitle: INITIAL_AUTO_SUBTITLE_STATE,
  autoSubtitleWasMuted: false,
  subtitleDeliveryInFlight: [],
  subtitleDeliveryTail: Promise.resolve(),
  subtitleTracksReady: false,
});

/** What a new session takes over from the one it replaces. */
export const carryOverSession = (
  session: NativeSession,
  previous: NativeSession,
  replace: boolean,
) => {
  const sameItem = previous.item.Id === session.item.Id;
  // mpv's loadfile drops sub-added tracks; onLoad re-attaches an active sidecar.
  if (replace && sameItem) {
    session.subtitleSearchResults = previous.subtitleSearchResults;
    if (previous.localSubtitle?.active) {
      session.localSubtitle = previous.localSubtitle;
    }
  }
  // Mute belongs to the device, not the item.
  session.isMuted = previous.isMuted;
  // A new item gets the carried subtitle pick, which this feature may have
  // applied; onLoad adopts it while the sound is still off.
  session.autoSubtitle = sameItem
    ? previous.autoSubtitle
    : carryAutoSubtitleState(previous.autoSubtitle, {
        isMuted: previous.isMuted,
      });
  session.autoSubtitleWasMuted = sameItem
    ? previous.autoSubtitleWasMuted
    : false;
};

/**
 * Remembers a deliberate track pick as the series preference, by language
 * (indexes differ between episode files). A sidecar has no language to keep.
 */
export const rememberSeriesSelection = (
  session: NativeSession,
  kind: "audio" | "subtitle",
  jellyfinIndex: number,
  settings: Pick<
    Settings,
    "rememberAudioSelections" | "rememberSubtitleSelections"
  > | null,
) => {
  const item = session.item;
  if (item?.Type !== "Episode" || !item.SeriesId) return;
  if (isLocalSubtitleIndex(jellyfinIndex)) return;
  const streams = session.stream.mediaSource.MediaStreams;
  if (kind === "audio") {
    if (!settings?.rememberAudioSelections) return;
    const lang = streams?.find(
      (s) => s.Index === jellyfinIndex && s.Type === "Audio",
    )?.Language;
    if (lang) rememberSeriesTrack(item.SeriesId, { audioLang: lang });
    return;
  }
  if (!settings?.rememberSubtitleSelections) return;
  if (jellyfinIndex === -1) {
    rememberSeriesTrack(item.SeriesId, { subtitleLang: "off" });
    return;
  }
  const lang = streams?.find(
    (s) => s.Index === jellyfinIndex && s.Type === "Subtitle",
  )?.Language;
  if (lang) rememberSeriesTrack(item.SeriesId, { subtitleLang: lang });
};

export const mapSearchResults = (
  results: SubtitleSearchResult[],
): NativePlayerSubtitleSearchResult[] =>
  results.map((r) => ({
    id: r.id,
    name: r.name,
    providerName: r.providerName,
    format: r.format,
    language: r.language,
    communityRating: r.communityRating,
    downloadCount: r.downloadCount,
    isHashMatch: r.isHashMatch,
    hearingImpaired: r.hearingImpaired,
    aiTranslated: r.aiTranslated,
  }));

/**
 * The engine's track for a sidecar file, newest first: a re-download with the
 * same name adds a second track, and mpv ids grow.
 */
export const findSidecarTrack = async (path: string) => {
  const tracks = await nativePlayerGetSubtitleTracks();
  const fileName = path.split("/").pop();
  return [...tracks]
    .reverse()
    .find(
      (candidate) =>
        candidate.external &&
        typeof candidate.externalFilename === "string" &&
        (candidate.externalFilename === path ||
          (!!fileName && candidate.externalFilename.endsWith(fileName))),
    );
};

/**
 * Waits briefly for a closing player to be gone: iOS refuses a new one until
 * the old one's cross-dissolve ends, after onDismiss.
 */
export const waitForClosingNativePlayer = async () => {
  const deadline = Date.now() + NATIVE_PLAYER_CLOSE_WAIT_MS;
  while (isNativePlayerPresented() && Date.now() < deadline) {
    await new Promise((resolve) =>
      setTimeout(resolve, NATIVE_PLAYER_CLOSE_POLL_MS),
    );
  }
};

/**
 * Auto adapting the stream it asked for, carried over a swap or new. None for
 * a picked quality, offline, in a SyncPlay group (a swap holds every member),
 * or with the setting off.
 */
export const adaptiveAutoFor = (
  seed: NativePlayerSessionSeed,
  settings: Settings,
  carried: AdaptiveAuto | undefined,
  syncPlay: boolean,
): AdaptiveAuto | undefined => {
  if (
    seed.offline ||
    syncPlay ||
    seed.bitrateValue !== AUTO_BITRATE_VALUE ||
    settings.autoBitrateAdapt === false
  ) {
    return undefined;
  }
  const adaptive =
    carried ??
    new AdaptiveAuto({
      ceiling: seed.maxStreamingBitrate,
      ratio: autoBitrateOptions(settings).ratio,
    });
  adaptive.startStream({
    now: Date.now(),
    cap: seed.maxStreamingBitrate,
    streamBitrate: streamBitrateOf(seed.playMethod, seed.stream.mediaSource),
    mediaBitrate: seed.stream.mediaSource.Bitrate ?? undefined,
    cacheTarget: settings.mpvCacheSeconds ?? ADAPTIVE_CACHE_TARGET_SECONDS,
  });
  return adaptive;
};
