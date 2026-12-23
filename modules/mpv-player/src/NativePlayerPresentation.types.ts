/**
 * Mirror of PlayerConfig.swift and NativePlayerModule.swift. Times cross the
 * bridge in seconds (ms where named): native never sees Jellyfin ticks.
 */

export type NativePlayerPlayMethod =
  | "DirectPlay"
  | "DirectStream"
  | "Transcode";

export type NativePlayerStreamConfig = {
  url: string;
  headers?: Record<string, string>;
  externalSubtitles?: string[];
  startPositionSec?: number;
  autoplay?: boolean;
  /** 1-based mpv ids; -1 disables subtitles. */
  initialSubtitleMpvId?: number;
  initialAudioMpvId?: number;
  playMethod?: NativePlayerPlayMethod;
  transcodeReasons?: string[];
  cacheConfig?: {
    enabled?: "auto" | "yes" | "no";
    cacheSeconds?: number;
    maxBytes?: number;
    maxBackBytes?: number;
  };
  /** For the zoom-to-fill subtitle compensation. */
  videoWidth?: number;
  videoHeight?: number;
  /**
   * Sent only with match refresh rate on. Android picks a display mode with it:
   * direct-played MKV gives no frame rate, and 25fps judders on a 60Hz panel.
   */
  contentFrameRate?: number;
};

export type NativePlayerMetadata = {
  /** Tells a load() swap whether the item changed. */
  itemId?: string;
  title?: string;
  subtitle?: string;
  artworkUri?: string;
  artworkHeaders?: Record<string, string>;
  isEpisode?: boolean;
};

export type NativePlayerChapter = {
  name?: string;
  startSec: number;
};

export type NativePlayerSegmentType =
  | "Intro"
  | "Outro"
  | "Recap"
  | "Commercial"
  | "Preview";

/** Resolved in JS from the skip settings: native never reads settings. */
export type NativePlayerSegmentSkipMode = "none" | "ask" | "auto";

export type NativePlayerSegment = {
  type: NativePlayerSegmentType;
  startSec: number;
  endSec: number;
  /** Native defaults to "ask". */
  skipMode?: NativePlayerSegmentSkipMode;
};

export type NativePlayerTrickplay = {
  intervalMs: number;
  /** Jellyfin TileWidth. */
  tileCols: number;
  /** Jellyfin TileHeight. */
  tileRows: number;
  thumbWidth: number;
  thumbHeight: number;
  /** By sheet index; online they carry the ApiKey, offline they are file:// paths. */
  sheetUrls: string[];
  headers?: Record<string, string>;
};

export type NativePlayerNextEpisode = {
  itemId: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  /** 0 shows the button with no countdown. */
  countdownSeconds?: number;
  /** EOF shows "Still watching?" instead of advancing; Continue sends a "userTap" request. */
  stillWatchingRequired?: boolean;
};

export type NativePlayerTrackMenuItem = {
  label: string;
  jellyfinIndex: number;
  selected?: boolean;
  /** Re-negotiates, so native does not checkmark it; JS pushes updateTrackMenus after. */
  requiresReload?: boolean;
};

export type NativePlayerTrackMenus = {
  /** Includes "Off" (jellyfinIndex -1). */
  subtitles: NativePlayerTrackMenuItem[];
  audio: NativePlayerTrackMenuItem[];
  /** Online only. jellyfinIndex is the bitrate in bps, -1 = Max. */
  quality?: NativePlayerTrackMenuItem[];
};

export type NativePlayerEpisodeListItem = {
  itemId: string;
  title: string;
  indexNumber?: number;
  imageUrl?: string;
  /** 0-100. */
  progressPercent?: number;
  isCurrent?: boolean;
};

export type NativePlayerSubtitleSearchResult = {
  id: string;
  name: string;
  providerName: string;
  format?: string;
  language?: string;
  communityRating?: number;
  downloadCount?: number;
  isHashMatch?: boolean;
  hearingImpaired?: boolean;
  aiTranslated?: boolean;
};

export type NativePlayerSubtitleSearchState = {
  status:
    | "idle"
    | "searching"
    | "results"
    | "error"
    | "downloading"
    | "applied";
  results?: NativePlayerSubtitleSearchResult[];
  errorMessage?: string;
};

export type NativePlayerSubtitleStyle = {
  scale?: number;
  /** Platform calibration applied natively before surface compensation. */
  renderScaleMultiplier?: number;
  scaleLocked?: boolean;
  marginY?: number;
  alignX?: "left" | "center" | "right";
  alignY?: "top" | "center" | "bottom";
  color?: string;
  font?: string;
  background?: string;
  backgroundPadding?: number;
  assOverride?: "no" | "force";
};

/** endsAt holds a literal %TIME% and stopPlayingTitle a %TITLE%; native fills them in. */
export type NativePlayerStrings = Partial<
  Record<
    | "skipIntro"
    | "skipCredits"
    | "skipRecap"
    | "skipCommercial"
    | "skipPreview"
    | "segmentSkippedIntro"
    | "segmentSkippedOutro"
    | "segmentSkippedRecap"
    | "segmentSkippedCommercial"
    | "segmentSkippedPreview"
    | "nextEpisode"
    | "playNow"
    | "cancel"
    | "episodes"
    | "speed"
    | "audio"
    | "subtitles"
    | "chapters"
    | "technicalInfo"
    | "playbackError"
    | "close"
    | "reset"
    | "off"
    | "quality"
    | "subtitleSize"
    | "subtitleSync"
    | "audioSync"
    | "volumeBoost"
    | "dialogueBoost"
    | "monoAudio"
    | "rotate"
    | "lockControls"
    | "unlock"
    | "stillWatching"
    | "continueWatching"
    | "goBack"
    | "endsAt"
    | "zoomToFill"
    | "stop"
    | "stopPlayback"
    | "stopPlayingTitle"
    | "stopPlayingConfirm"
    | "sleepTimer"
    | "sleepTimerOff"
    | "searchSubtitles"
    | "searchFailed"
    | "noSubtitlesFound"
    | "nowPlaying"
    | "audioAndSubtitles"
    | "back"
    | "brightness"
    | "closePlayer"
    | "connectionLost"
    | "errorMessage"
    | "errorNotTrusted"
    | "errorTitle"
    | "hideControls"
    | "keepWatching"
    | "more"
    | "pause"
    | "pictureInPicture"
    | "play"
    | "position"
    | "previousEpisode"
    | "showControls"
    | "skipBack"
    | "skipForward"
    | "technicalInfoRow"
    | "volume",
    string
  >
>;

/** "#RRGGBB" each: the app's accent, so the native controls hold no copy of it. */
export type NativePlayerColors = {
  accent: string;
  onAccent: string;
  accentText: string;
};

export type NativePlayerUIOptions = {
  /** iPhone only; the other native controls ignore it. */
  colors?: NativePlayerColors;
  orientationLock?: "landscape" | "none";
  allowPip?: boolean;
  seekForwardSec?: number;
  seekBackwardSec?: number;
  initialPlaybackSpeed?: number;
  hapticsEnabled?: boolean;
  showVolumeSlider?: boolean;
  showBrightnessSlider?: boolean;
  horizontalSwipeSeekEnabled?: boolean;
  brightnessSwipeEnabled?: boolean;
  volumeSwipeEnabled?: boolean;
  holdToSpeedEnabled?: boolean;
  holdToSpeedRate?: number;
  pinchToZoomEnabled?: boolean;
  doubleTapToSeekEnabled?: boolean;
  /** TV only. */
  confirmExitEnabled?: boolean;
  /** iPhone only: the More panel offers the technical info. */
  technicalInfoEnabled?: boolean;
  subtitleSearchEnabled?: boolean;
  /** ISO 639-2 codes with display names. */
  subtitleSearchLanguages?: { code: string; name: string }[];
  subtitleSearchDefaultLanguage?: string;
  strings?: NativePlayerStrings;
};

/**
 * ExoPlayer exists on Android only; a name the platform does not build is
 * refused at present (ERR_UNSUPPORTED_ENGINE). Absent means mpv.
 */
export type NativePlayerEngine = "mpv" | "exoplayer";

export type NativePlayerSyncPlayState = {
  groupId: string;
  groupName: string;
  status: string;
  connected: boolean;
  busy: boolean;
  error?: string;
  playlist: {
    itemId: string;
    playlistItemId: string;
    title: string;
    subtitle?: string;
    /** Loaded with the config's image headers. */
    imageUrl?: string;
  }[];
  currentPlaylistItemId?: string;
  repeatMode: "RepeatNone" | "RepeatOne" | "RepeatAll";
  shuffleMode: "Sorted" | "Shuffle";
  ignoreWait: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
  strings: Record<string, string>;
};

/** Corrected client deadline; native owns scheduling and decoder operations. */
export type NativePlayerSyncPlayCommand = {
  commandId: string;
  groupId: string;
  playlistItemId: string;
  command: "Pause" | "Unpause" | "Seek" | "Stop";
  executeAtMs: number;
  positionSec: number;
};

export type NativePlayerSyncPlayAction = {
  action:
    | "play"
    | "pause"
    | "seek"
    | "next"
    | "previous"
    | "stop"
    | "leave"
    // Out of the group because the app went away, not because the user asked.
    | "suspend"
    | "refresh"
    | "repeat"
    | "shuffle"
    | "ignoreWait"
    | "select"
    | "remove"
    | "move"
    | "clear"
    | "ended";
  positionSec?: number;
  playlistItemId?: string;
  newIndex?: number;
  mode?: string;
  value?: boolean;
};

export type NativePlayerConfig = {
  stream: NativePlayerStreamConfig;
  metadata?: NativePlayerMetadata;
  /** Proxy auth headers for the thumbnails native loads itself. */
  imageHeaders?: Record<string, string>;
  chapters?: NativePlayerChapter[];
  segments?: NativePlayerSegment[];
  trickplay?: NativePlayerTrickplay;
  nextEpisode?: NativePlayerNextEpisode;
  episodeList?: NativePlayerEpisodeListItem[];
  tracks?: NativePlayerTrackMenus;
  subtitleStyle?: NativePlayerSubtitleStyle;
  ui?: NativePlayerUIOptions;
  engine?: NativePlayerEngine;
  /** Android mpv only; absent means gpu-next. */
  voDriver?: "gpu-next" | "gpu";
  syncPlay?: NativePlayerSyncPlayState;
};

export type NativePlayerProgressPayload = {
  position: number;
  duration: number;
  progress: number;
  cacheSeconds: number;
  /** The first authoritative tick after a seek. */
  didSeek?: boolean;
  /**
   * The tick a seek sends at once, with the target rather than where mpv
   * landed: the listener moves the tracked position but does not report.
   */
  trackingOnly?: boolean;
};

export type NativePlayerStateChangePayload = {
  isPaused?: boolean;
  isPlaying?: boolean;
  isLoading?: boolean;
  isReadyToSeek?: boolean;
};

export type NativePlayerTrackSelectionRequest = {
  kind: "subtitle" | "audio";
  jellyfinIndex: number;
  positionSec: number;
};

export type NativePlayerNextEpisodeRequest = {
  reason: "userTap" | "countdown";
  positionSec: number;
};

export type NativePlayerDismissReason =
  | "closeButton"
  | "programmatic"
  | "playbackEnded"
  | "error";

export type NativePlayerDismissPayload = {
  positionSec: number;
  durationSec: number;
  reason: NativePlayerDismissReason;
};

export type NativePlayerEvents = {
  onSyncPlayAction: (payload: NativePlayerSyncPlayAction) => void;
  /** `muted` combines device volume and player mute. */
  onLoad: (payload: {
    url: string;
    muted?: boolean;
    isPlaying?: boolean;
  }) => void;
  onProgress: (payload: NativePlayerProgressPayload) => void;
  onPlaybackStateChange: (payload: NativePlayerStateChangePayload) => void;
  onError: (payload: { error: string }) => void;
  /** Fires again after each external sub-add: resolve the subtitle on every fire. */
  onTracksReady: (payload: Record<string, never>) => void;
  onPictureInPictureChange: (payload: { isActive: boolean }) => void;
  onTrackSelectionRequested: (
    payload: NativePlayerTrackSelectionRequest,
  ) => void;
  onSpeedChange: (payload: { speed: number }) => void;
  /** bitrateValue in bps, -1 = Max, -2 = Auto. */
  onQualitySelected: (payload: {
    bitrateValue: number;
    positionSec: number;
  }) => void;
  onSubtitleScaleChange: (payload: { scale: number }) => void;
  /** A JS window-level orientation lock outvotes the native VC: JS re-locks. */
  onOrientationChangeRequested: (payload: {
    orientation: "portrait" | "landscape";
  }) => void;
  onNextEpisodeRequested: (payload: NativePlayerNextEpisodeRequest) => void;
  onPreviousEpisodeRequested: (payload: { positionSec: number }) => void;
  onEpisodeSelected: (payload: { itemId: string; positionSec: number }) => void;
  /** EOF with no next episode; native dismisses itself after. */
  onPlaybackEnded: (payload: { positionSec: number }) => void;
  onDismiss: (payload: NativePlayerDismissPayload) => void;
  /** Answer with updateSubtitleSearch. */
  onSubtitleSearchRequested: (payload: { language: string }) => void;
  onSubtitleDownloadRequested: (payload: {
    resultId: string;
    positionSec: number;
  }) => void;
  /** Device volume crossed zero, either way. */
  onMuteStateChanged: (payload: {
    muted: boolean;
    positionSec: number;
  }) => void;
};
