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
import { adjacentTracks } from "@/features/player/adjacentTracks";
import type { NativePlayerSessionSeed } from "@/features/player/buildNativePlayerConfig";
import type { NativePlaybackReportQueue } from "@/features/player/playbackReportQueue";
import { isLocalSubtitleIndex } from "@/features/player/subtitleIndex";
import type { buildNativeSyncPlayState } from "@/features/player/syncPlay";
import type { NativeSyncPlayBufferingReporter } from "@/features/player/syncPlayBuffering";
import { burnedInDownloadSubtitle } from "@/features/player/trackMenu";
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
  nativePlayerShowNotice,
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
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";

// Not React state: a tick in flight must never see a stale value.
export interface NativeSession extends NativePlayerSessionSeed {
  isReady: boolean;
  isBuffering: boolean;
  adaptive?: AdaptiveAuto;
  // The player sends nothing during a stall.
  stallWatch?: ReturnType<typeof setInterval>;
  syncPlaylistItemId?: string;
  currentAudioIndex: number | undefined;
  currentSubtitleIndex: number;
  positionMs: number;
  isPlaying: boolean;
  hasPlaybackStarted: boolean;
  reportedStopKey: string | null;
  liveStreamReleased: boolean;
  // The engine swaps in place: the outgoing stream's events still arrive until onLoad.
  awaitingLoad: boolean;
  cachedToEnd: boolean;
  // Only a committed session reports: a stop the server never saw start overwrites the resume point.
  committed: boolean;
  lastProgressReportAt: number;
  subtitleSearchResults: SubtitleSearchResult[] | null;
  subtitleSearchToken: number;
  // Only on the engine, so while active the reported subtitle index is -1.
  localSubtitle: { path: string; label: string; active: boolean } | null;
  localSubtitleMisses: number;
  isMuted: boolean;
  autoSubtitle: AutoSubtitleState;
  autoSubtitleWasMuted: boolean;
  subtitleDeliveryInFlight: number[];
  // One download at a time: Jellyfin's first extraction races itself into a corrupt file.
  subtitleDeliveryTail: Promise<void>;
  // The engine drops sidecar adds before its load lists the tracks.
  subtitleTracksReady: boolean;
}

type SyncPlay = ReturnType<typeof useSyncPlay>;
type RemoteSubtitles = ReturnType<typeof useRemoteSubtitles>;
type PlaybackManager = ReturnType<typeof usePlaybackManager>;

export interface NativePlayerEnv {
  t: TFunction;
  queryClient: QueryClient;
  downloads: ReturnType<typeof useDownload>;
  updateSettings: ReturnType<typeof useSettings>["updateSettings"];
  lockOrientation: ReturnType<typeof useOrientation>["lockOrientation"];
  restoreOrientation: ReturnType<typeof useOrientation>["restoreOrientation"];
  coverUntilUpright: ReturnType<typeof useOrientation>["coverUntilUpright"];
  revalidateProgressCache: () => void;
  setActiveItem: (item: BaseItemDto | null) => void;
  setIsActive: (active: boolean) => void;
}

export interface SwapOverrides {
  audioIndex?: number;
  subtitleIndex?: number;
  positionTicks?: number;
  bitrateValue?: BitrateRequest;
  // The cap Auto stepped to, keeping Auto.
  cap?: { value: number | undefined };
}

// Read at call time, so handlers never close over a stale render.
export interface NativePlayerCore {
  env: MutableRefObject<NativePlayerEnv>;
  // False when the swap failed; true when it happened or the player closed under it.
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
  syncBufferingReporter: NativeSyncPlayBufferingReporter;
  // Overlapping requests interleave; only the newest commits.
  playRequestTokenRef: MutableRefObject<number>;
  nativePipRef: MutableRefObject<boolean>;
  // The open player refuses an upright window: locked by the setting or its rotate button.
  landscapeOnlyRef: MutableRefObject<boolean>;
  aliveRef: MutableRefObject<boolean>;
  lastDismissalRef: MutableRefObject<{
    session: NativeSession;
    reason: NativePlayerDismissReason;
  } | null>;
  countdownAdvanced: WeakSet<NativeSession>;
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
  // onLoad adopts a carried auto pick while the sound is still off.
  session.autoSubtitle = sameItem
    ? previous.autoSubtitle
    : carryAutoSubtitleState(previous.autoSubtitle, {
        isMuted: previous.isMuted,
      });
  session.autoSubtitleWasMuted = sameItem
    ? previous.autoSubtitleWasMuted
    : false;
};

// By language: indexes differ between episode files.
export const rememberSeriesSelection = (
  session: NativeSession,
  kind: "audio" | "subtitle",
  jellyfinIndex: number,
  settings: Pick<
    Settings,
    "rememberAudioSelections" | "rememberSubtitleSelections"
  > | null,
) => {
  if (isLocalSubtitleIndex(jellyfinIndex)) return;
  // The picture itself: its flags would steer the next episode, though nothing was chosen.
  if (
    kind === "subtitle" &&
    session.offline &&
    burnedInDownloadSubtitle(session.downloadedItem)?.Index === jellyfinIndex
  ) {
    return;
  }
  const stream = session.stream.mediaSource.MediaStreams?.find(
    (s) =>
      s.Index === jellyfinIndex &&
      s.Type === (kind === "audio" ? "Audio" : "Subtitle"),
  );
  rememberSeriesTrackFromRow({
    item: session.item,
    kind,
    row:
      kind === "subtitle" && jellyfinIndex === -1
        ? { kind: "off" }
        : {
            kind: "server",
            language: stream?.Language ?? undefined,
            forced: stream?.IsForced === true,
          },
    settings,
  });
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

/** A download is followed by a download, or streams on past the last one. */
export const followsOffline = (
  core: NativePlayerCore,
  session: NativeSession,
  next: BaseItemDto,
): boolean =>
  session.offline &&
  !!next.Id &&
  !!core.env.current.downloads.getDownloadedItemById(next.Id);

/** The tracks `next` plays with after `session`, for the swap and its warm-up alike. */
export const tracksForNext = (
  core: NativePlayerCore,
  session: NativeSession,
  next: BaseItemDto,
) =>
  adjacentTracks({
    item: next,
    settings: core.settingsRef.current,
    previous: {
      // One downloaded for this file says nothing about the next one's.
      subtitleIndex: session.localSubtitle?.active
        ? undefined
        : session.currentSubtitleIndex,
      audioIndex: session.currentAudioIndex,
    },
    playing: session.stream.mediaSource,
    offline: followsOffline(core, session, next),
    nextDownload:
      session.offline && next.Id
        ? core.env.current.downloads.getDownloadedItemById(next.Id)
        : undefined,
  });

/** A change the user asked for failed and `session` plays on. */
export const noticeFailure = (
  core: NativePlayerCore,
  session: NativeSession,
  key: "adafin.player.episode_failed" | "adafin.player.change_failed",
) => {
  if (core.sessionRef.current !== session) return;
  nativePlayerShowNotice(core.env.current.t(key)).catch(() => {});
};

// Newest first: a re-download with the same name adds a second track.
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

// iOS refuses a new player until the old one's cross-dissolve ends, after onDismiss.
export const waitForClosingNativePlayer = async () => {
  const deadline = Date.now() + NATIVE_PLAYER_CLOSE_WAIT_MS;
  while (isNativePlayerPresented() && Date.now() < deadline) {
    await new Promise((resolve) =>
      setTimeout(resolve, NATIVE_PLAYER_CLOSE_POLL_MS),
    );
  }
};

// Not in a SyncPlay group: a swap holds every member.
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
