import {
  type BaseItemKind,
  type CultureDto,
  type ItemFilter,
  type ItemSortBy,
  type SortOrder,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client";
import { Platform } from "react-native";
import {
  BITRATE_DETECTION_TTL_MS,
  DETECTED_BITRATE_RATIO,
  IN_NETWORK_MIN_BITRATE,
} from "@/constants/Bitrate";
import {
  DEFAULT_MUSIC_NORMALIZATION_MODE,
  type MusicNormalizationMode,
} from "@/constants/Music";
import type { Bitrate } from "@/constants/Playback";
import {
  DEFAULT_STILL_WATCHING_PRESET,
  type StillWatchingPreset,
} from "@/constants/StillWatching";
import * as ScreenOrientation from "@/packages/expo-screen-orientation";
import { AUTO_BITRATE } from "@/utils/bitrate";
import type { VideoPlayer } from "./videoPlayer";

export const ScreenOrientationEnum: Record<
  (typeof ScreenOrientation.OrientationLock)[keyof typeof ScreenOrientation.OrientationLock],
  string
> = {
  [ScreenOrientation.OrientationLock.DEFAULT]:
    "home.settings.other.orientations.DEFAULT",
  [ScreenOrientation.OrientationLock.ALL]:
    "home.settings.other.orientations.ALL",
  [ScreenOrientation.OrientationLock.PORTRAIT]:
    "home.settings.other.orientations.PORTRAIT",
  [ScreenOrientation.OrientationLock.PORTRAIT_UP]:
    "home.settings.other.orientations.PORTRAIT_UP",
  [ScreenOrientation.OrientationLock.PORTRAIT_DOWN]:
    "home.settings.other.orientations.PORTRAIT_DOWN",
  [ScreenOrientation.OrientationLock.LANDSCAPE]:
    "home.settings.other.orientations.LANDSCAPE",
  [ScreenOrientation.OrientationLock.LANDSCAPE_LEFT]:
    "home.settings.other.orientations.LANDSCAPE_LEFT",
  [ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT]:
    "home.settings.other.orientations.LANDSCAPE_RIGHT",
  [ScreenOrientation.OrientationLock.OTHER]:
    "home.settings.other.orientations.OTHER",
  [ScreenOrientation.OrientationLock.UNKNOWN]:
    "home.settings.other.orientations.UNKNOWN",
};

export type LibraryOptions = {
  display: "row" | "list";
  cardStyle: "compact" | "detailed";
  imageStyle: "poster" | "cover";
  showTitles: boolean;
  showStats: boolean;
};

export type Home = {
  sections: Array<HomeSection>;
};

export type HomeSection = {
  title?: string;
  orientation?: "horizontal" | "vertical";
  items?: HomeSectionItemResolver;
  nextUp?: HomeSectionNextUpResolver;
  latest?: HomeSectionLatestResolver;
  custom?: HomeSectionCustomEndpointResolver;
};

export type HomeSectionItemResolver = {
  title?: string;
  sortBy?: Array<ItemSortBy>;
  sortOrder?: Array<SortOrder>;
  includeItemTypes?: Array<BaseItemKind>;
  genres?: Array<string>;
  parentId?: string;
  limit?: number;
  filters?: Array<ItemFilter>;
};

export type HomeSectionCustomEndpointResolver = {
  title?: string;
  endpoint: string;
  headers?: any;
  query?: any;
};

export type HomeSectionNextUpResolver = {
  parentId?: string;
  limit?: number;
  enableResumable?: boolean;
  enableRewatching?: boolean;
};

export type HomeSectionLatestResolver = {
  parentId?: string;
  limit?: number;
  groupItems?: boolean;
  isPlayed?: boolean;
  includeItemTypes?: Array<BaseItemKind>;
};

export enum TVTypographyScale {
  Small = "small",
  Default = "default",
  Large = "large",
  ExtraLarge = "extraLarge",
}

export type SegmentSkipMode = "none" | "ask" | "auto";

// How the server transcodes surround audio. Mobile devices cannot pass it
// through to a receiver, so this mostly steers bandwidth and server load.
export enum AudioTranscodeMode {
  Auto = "auto", // Platform defaults (recommended)
  ForceStereo = "stereo",
  Allow51 = "5.1", // Allow up to 5.1, transcode 7.1+
  AllowAll = "passthrough",
}

// TV only: signs out after this long without input.
export enum InactivityTimeout {
  Disabled = 0,
  OneMinute = 60000,
  FiveMinutes = 300000,
  FifteenMinutes = 900000,
  ThirtyMinutes = 1800000,
  OneHour = 3600000,
  FourHours = 14400000,
  TwentyFourHours = 86400000,
}

export type MpvCacheMode = "auto" | "yes" | "no";
export type MpvVoDriver = "gpu-next" | "gpu";

export type HomeHeroSection = "continueWatching" | "nextUp" | "recentlyAdded";
export type HomeHeroMediaType = "movie" | "tv";

export type Settings = {
  home?: Home | null;
  deviceProfile?: "Expo" | "Native" | "Old";
  preferedLanguage?: string;
  searchEngine: "Marlin" | "Jellyfin" | "Streamystats";
  /** Unset means MPV (see getActiveVideoPlayer). */
  videoPlayer?: VideoPlayer;
  marlinServerUrl?: string;
  streamyStatsServerUrl?: string;
  streamyStatsMovieRecommendations?: boolean;
  streamyStatsSeriesRecommendations?: boolean;
  streamyStatsPromotedWatchlists?: boolean;
  /** iOS only: a Live Activity while a download runs. */
  showDownloadLiveActivity: boolean;
  defaultBitrate?: Bitrate;
  /** Auto: the share of the measured speed a stream may take. */
  autoBitrateRatio: number;
  /** Auto: how long a measure is used before the next, in minutes. */
  autoBitrateTtlMinutes: number;
  /** Auto: the least a stream gets in the server's network, in bit/s; 0 for none. */
  autoBitrateInNetworkMin: number;
  /** Auto: steps down when a stream stalls, and back up once the link allows. */
  autoBitrateAdapt: boolean;
  libraryOptions: LibraryOptions;
  defaultAudioLanguage: CultureDto | null;
  playDefaultAudioTrack: boolean;
  rememberAudioSelections: boolean;
  defaultSubtitleLanguage: CultureDto | null;
  subtitleMode: SubtitlePlaybackMode;
  rememberSubtitleSelections: boolean;
  /** Subtitles on while audio is muted, and off again after. */
  subtitlesOnMute: boolean;
  /** Lets that pick a subtitle the server must re-process the stream for; off, so a volume key never interrupts playback. */
  subtitlesOnMuteAllowRestart: boolean;
  defaultVideoOrientation: (typeof ScreenOrientation.OrientationLock)[keyof typeof ScreenOrientation.OrientationLock];
  forwardSkipTime: number;
  rewindSkipTime: number;
  showCustomMenuLinks: boolean;
  disableHapticFeedback: boolean;
  subtitleSize: number;
  subtitleBackground: boolean;
  subtitleBackgroundOpacity: number;
  subtitleBackgroundPadding: number;
  subtitleFont: string;
  subtitleColor: string;
  subtitleMarginY?: number;
  subtitleAlignX?: "left" | "center" | "right";
  subtitleAlignY?: "top" | "center" | "bottom";
  safeAreaInControlsEnabled: boolean;
  seerrServerUrl?: string;
  /** Seerr admin API key: signs the user in via their Jellyfin ID, no password. */
  seerrApiKey?: string;
  /** Seerr's /auth/jellyfin takes the password, not the token, so this keeps it in the secure store (only with a Seerr server). */
  autoLoginSeerr: boolean;
  useKefinTweaks: boolean;
  hiddenLibraries?: string[];
  /** See constants/StillWatching.ts. */
  stillWatchingPreset: StillWatchingPreset;
  autoPlayNextEpisode: boolean;
  /** TV only: ask "Stop playback?" when Back is pressed during playback. */
  confirmBeforeStoppingPlayback: boolean;
  /** SyncPlay: join groups without being waited for. Per device. */
  syncPlayIgnoreWait: boolean;
  skipIntro: SegmentSkipMode;
  skipOutro: SegmentSkipMode;
  skipRecap: SegmentSkipMode;
  skipCommercial: SegmentSkipMode;
  skipPreview: SegmentSkipMode;
  /** Ask whether to resume or start over when playing an in-progress item. */
  showResumeDialog: boolean;
  defaultPlaybackSpeed: number;
  playbackSpeedPerMedia: Record<string, number>;
  playbackSpeedPerShow: Record<string, number>;
  mpvCacheEnabled?: MpvCacheMode;
  mpvCacheSeconds?: number;
  mpvDemuxerMaxBytes?: number; // MB
  mpvDemuxerMaxBackBytes?: number; // MB
  /** Android only. */
  mpvVoDriver?: MpvVoDriver;
  enableHorizontalSwipeSkip: boolean;
  enableLeftSideBrightnessSwipe: boolean;
  enableRightSideVolumeSwipe: boolean;
  enableHoldToSpeed: boolean;
  holdToSpeedRate: number;
  enablePinchToZoom: boolean;
  enableDoubleTapToSeek: boolean;
  hideVolumeSlider: boolean;
  hideBrightnessSlider: boolean;
  mergeNextUpAndContinueWatching: boolean;
  /** Episodes about to air, from every TV library. */
  showUpcomingOnHome: boolean;
  /** "Hidden" lists that combine: empty shows everything. */
  hiddenHomeHeroSections?: HomeHeroSection[];
  hiddenHomeHeroMediaTypes?: HomeHeroMediaType[];
  /** The episode's own image instead of the series thumb in Next Up and Continue Watching. */
  useEpisodeImagesForNextUp: boolean;
  /** Apple TV only: the fully native tvOS player (needs tvOS 26+). */
  nativeVideoPlayerTV: boolean;
  /** Android TV only: the fully native player (opt-in). */
  nativeVideoPlayerAndroidTV?: boolean;
  /** Android TV only: match the display's refresh rate to the video; off, as most panels flash black on the switch. */
  matchRefreshRate?: boolean;
  showHomeBackdrop: boolean;
  /** The hero on every platform; the old TV-only `showTVHeroCarousel` is migrated in `loadSettings`. */
  showHeroCarousel: boolean;
  tvTypographyScale: TVTypographyScale;
  showSeriesPosterOnEpisode: boolean;
  tvThemeMusicEnabled: boolean;
  hideRemoteSessionButton: boolean;
  hideWatchlistsTab: boolean;
  audioLookaheadEnabled: boolean;
  audioLookaheadCount: number;
  audioMaxCacheSizeMB: number;
  preferLocalAudio: boolean;
  /** Evens out loudness between music tracks with the server's gains. */
  musicNormalizationMode: MusicNormalizationMode;
  audioTranscodeMode: AudioTranscodeMode;
  // Third-party lookups straight from the client, so each can be turned off.
  wikidataAwardsEnabled: boolean;
  openSubtitlesEnabled: boolean;
  openSubtitlesApiKey?: string;
  inactivityTimeout: InactivityTimeout;
};

export interface Lockable<T> {
  locked: boolean;
  value: T;
}

export type PluginLockableSettings = {
  [K in keyof Settings]: Lockable<Settings[K]>;
};

export const defaultValues: Settings = {
  home: null,
  deviceProfile: "Expo",
  preferedLanguage: undefined,
  searchEngine: "Jellyfin",
  // videoPlayer stays unset: getActiveVideoPlayer() resolves it, so existing
  // installs are unaffected.
  marlinServerUrl: "",
  streamyStatsServerUrl: "",
  streamyStatsMovieRecommendations: false,
  streamyStatsSeriesRecommendations: false,
  streamyStatsPromotedWatchlists: false,
  showDownloadLiveActivity: true,
  defaultBitrate: AUTO_BITRATE,
  autoBitrateRatio: DETECTED_BITRATE_RATIO,
  autoBitrateTtlMinutes: BITRATE_DETECTION_TTL_MS / 60_000,
  autoBitrateInNetworkMin: IN_NETWORK_MIN_BITRATE,
  autoBitrateAdapt: true,
  libraryOptions: {
    display: "list",
    cardStyle: "detailed",
    imageStyle: "cover",
    showTitles: true,
    showStats: true,
  },
  defaultAudioLanguage: null,
  playDefaultAudioTrack: true,
  rememberAudioSelections: true,
  defaultSubtitleLanguage: null,
  subtitleMode: SubtitlePlaybackMode.Default,
  rememberSubtitleSelections: true,
  subtitlesOnMute: true,
  subtitlesOnMuteAllowRestart: false,
  defaultVideoOrientation: ScreenOrientation.OrientationLock.DEFAULT,
  forwardSkipTime: 30,
  rewindSkipTime: 10,
  showCustomMenuLinks: false,
  disableHapticFeedback: false,
  subtitleSize: 1.0,
  subtitleBackground: false,
  subtitleBackgroundOpacity: 60,
  subtitleBackgroundPadding: 8,
  subtitleFont: "System",
  subtitleColor: "#FFFFFF",
  subtitleMarginY: 25,
  subtitleAlignX: "center",
  subtitleAlignY: "bottom",
  safeAreaInControlsEnabled: true,
  seerrServerUrl: undefined,
  seerrApiKey: undefined,
  autoLoginSeerr: true,
  useKefinTweaks: false,
  hiddenLibraries: [],
  stillWatchingPreset: DEFAULT_STILL_WATCHING_PRESET,
  autoPlayNextEpisode: true,
  confirmBeforeStoppingPlayback: false,
  syncPlayIgnoreWait: false,
  skipIntro: "ask",
  skipOutro: "ask",
  skipRecap: "ask",
  skipCommercial: "ask",
  skipPreview: "ask",
  showResumeDialog: false,
  defaultPlaybackSpeed: 1.0,
  playbackSpeedPerMedia: {},
  playbackSpeedPerShow: {},
  // Android TV gets tighter caps: with libmpv 1.0's larger baseline the mobile
  // budget pushed 2 GB boxes into swap death during 4K HDR playback.
  mpvCacheEnabled: "auto",
  mpvCacheSeconds: 10,
  mpvDemuxerMaxBytes: Platform.isTV && Platform.OS === "android" ? 75 : 150, // MB
  mpvDemuxerMaxBackBytes: Platform.isTV && Platform.OS === "android" ? 30 : 50, // MB
  mpvVoDriver: "gpu-next",
  enableHorizontalSwipeSkip: true,
  enableLeftSideBrightnessSwipe: true,
  enableRightSideVolumeSwipe: true,
  enableHoldToSpeed: true,
  holdToSpeedRate: 2.0,
  enablePinchToZoom: true,
  enableDoubleTapToSeek: false,
  hideVolumeSlider: false,
  hideBrightnessSlider: false,
  mergeNextUpAndContinueWatching: false,
  showUpcomingOnHome: false,
  hiddenHomeHeroSections: [],
  hiddenHomeHeroMediaTypes: [],
  useEpisodeImagesForNextUp: false,
  nativeVideoPlayerTV: true,
  nativeVideoPlayerAndroidTV: false,
  matchRefreshRate: false,
  showHomeBackdrop: true,
  showHeroCarousel: true,
  tvTypographyScale: TVTypographyScale.Default,
  showSeriesPosterOnEpisode: false,
  tvThemeMusicEnabled: true,
  hideRemoteSessionButton: false,
  hideWatchlistsTab: false,
  audioLookaheadEnabled: true,
  audioLookaheadCount: 1,
  audioMaxCacheSizeMB: 500,
  preferLocalAudio: true,
  musicNormalizationMode: DEFAULT_MUSIC_NORMALIZATION_MODE,
  audioTranscodeMode: AudioTranscodeMode.Auto,
  wikidataAwardsEnabled: true,
  openSubtitlesEnabled: true,
  inactivityTimeout: InactivityTimeout.Disabled,
};
