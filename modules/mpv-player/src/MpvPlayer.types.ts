import type { StyleProp, ViewStyle } from "react-native";
import type {
  NativePlayerSyncPlayAction,
  NativePlayerSyncPlayCommand,
  NativePlayerSyncPlayState,
} from "./NativePlayerPresentation.types";

export type OnLoadEventPayload = {
  url: string;
};

export type OnPlaybackStateChangePayload = {
  isPaused?: boolean;
  isPlaying?: boolean;
  isLoading?: boolean;
  isReadyToSeek?: boolean;
};

export type OnProgressEventPayload = {
  position: number;
  duration: number;
  progress: number;
  /** Seconds buffered ahead of the position. */
  cacheSeconds: number;
};

export type OnErrorEventPayload = {
  error: string;
};

export type OnTracksReadyEventPayload = Record<string, never>;

export type OnPictureInPictureChangePayload = {
  isActive: boolean;
};

export type NowPlayingMetadata = {
  title?: string;
  artist?: string;
  albumTitle?: string;
  artworkUri?: string;
  /** Custom proxy auth headers. */
  artworkHeaders?: Record<string, string>;
};

export type MpvPlayerModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
  /** iOS and tvOS only. */
  onNativeLog: (params: NativeLogEventPayload) => void;
};

export type ChangeEventPayload = {
  value: string;
};

export type NativeLogEventPayload = {
  message: string;
  type: string;
};

export type VideoSource = {
  url: string;
  headers?: Record<string, string>;
  externalSubtitles?: string[];
  startPosition?: number;
  autoplay?: boolean;
  loop?: boolean;
  /** mpv ids are 1-based; -1 turns subtitles off. */
  initialSubtitleId?: number;
  initialAudioId?: number;
  cacheConfig?: {
    enabled?: "auto" | "yes" | "no";
    cacheSeconds?: number;
    /** MB, as is maxBackBytes. */
    maxBytes?: number;
    maxBackBytes?: number;
  };
  /** Android only. */
  voDriver?: "gpu-next" | "gpu";
  /** Android TV only: mpv's hwdec, "mediacodec-copy" when left out. Builds before it ignore it. */
  tvDecoder?: "mediacodec-copy" | "mediacodec" | "no";
};

export type MpvPlayerViewProps = {
  source?: VideoSource;
  style?: StyleProp<ViewStyle>;
  nowPlayingMetadata?: NowPlayingMetadata;
  /**
   * The media session, notification and service (Android), the audio session and
   * lock screen (iOS), and automatic PiP. Player screen only: a preview clip that
   * took them stopped the user's music and went into PiP.
   */
  backgroundPlayback?: boolean;
  /** Android: the media session's fast forward and rewind steps. */
  sessionSkipSeconds?: { forward: number; backward: number };
  /** Android: the media session offers no seek, which went past the live edge. */
  liveStream?: boolean;
  onLoad?: (event: { nativeEvent: OnLoadEventPayload }) => void;
  onPlaybackStateChange?: (event: {
    nativeEvent: OnPlaybackStateChangePayload;
  }) => void;
  onProgress?: (event: { nativeEvent: OnProgressEventPayload }) => void;
  onError?: (event: { nativeEvent: OnErrorEventPayload }) => void;
  onTracksReady?: (event: { nativeEvent: OnTracksReadyEventPayload }) => void;
  onPictureInPictureChange?: (event: {
    nativeEvent: OnPictureInPictureChangePayload;
  }) => void;
  /** Android phones: the group this view follows, null when alone. */
  syncPlay?: MpvSyncPlayState | null;
  /** Asked for outside the app's own controls, or told by the view: the end, going away. */
  onSyncPlayAction?: (event: {
    nativeEvent: NativePlayerSyncPlayAction;
  }) => void;
};

export type MpvSyncPlayState = Pick<
  NativePlayerSyncPlayState,
  "groupId" | "connected" | "currentPlaylistItemId" | "hasNext" | "hasPrevious"
>;

export interface SubtitleStyleConfig {
  fontSize?: number;
  color?: string;
  font?: string;
  background?: string; // hex with alpha
  backgroundPadding?: number;
}

export interface MpvPlayerViewRef {
  play: () => Promise<void>;
  pause: () => Promise<void>;
  /** Frees the decoder before the next screen mounts. Safe to call twice. */
  destroy: () => Promise<void>;
  seekTo: (position: number) => Promise<void>;
  seekBy: (offset: number) => Promise<void>;
  setSpeed: (speed: number) => Promise<void>;
  getSpeed: () => Promise<number>;
  /** The player's own mute; the caller owns the state, so there is no getter. */
  setMute: (muted: boolean) => Promise<void>;
  isPaused: () => Promise<boolean>;
  getCurrentPosition: () => Promise<number>;
  getDuration: () => Promise<number>;
  startPictureInPicture: () => Promise<void>;
  stopPictureInPicture: () => Promise<void>;
  isPictureInPictureSupported: () => Promise<boolean>;
  isPictureInPictureActive: () => Promise<boolean>;
  getSubtitleTracks: () => Promise<SubtitleTrack[]>;
  setSubtitleTrack: (trackId: number) => Promise<void>;
  disableSubtitles: () => Promise<void>;
  getCurrentSubtitleTrack: () => Promise<number>;
  addSubtitleFile: (url: string, select?: boolean) => Promise<void>;
  setSubtitlePosition: (position: number) => Promise<void>;
  setSubtitleScale: (scale: number) => Promise<void>;
  /** mpv only, seconds; positive delays subtitles. */
  setSubtitleDelay?: (seconds: number) => Promise<void>;
  /** Android's mpv only, seconds; positive delays the sound. */
  setAudioDelay?: (seconds: number) => Promise<void>;
  /** Android's mpv only. Resolves once it ran, false when something newer replaced it. */
  applySyncPlayCommand?: (
    command: NativePlayerSyncPlayCommand,
  ) => Promise<boolean>;
  cancelSyncPlayCommands?: () => Promise<void>;
  /** Android's mpv only: React applies no props while the app is in picture in picture. */
  updateInPictureInPicture?: (
    props: Pick<
      MpvPlayerViewProps,
      "source" | "nowPlayingMetadata" | "syncPlay"
    >,
  ) => Promise<void>;
  setSubtitleMarginY: (margin: number) => Promise<void>;
  setSubtitleAlignX: (alignment: "left" | "center" | "right") => Promise<void>;
  setSubtitleAlignY: (alignment: "top" | "center" | "bottom") => Promise<void>;
  setSubtitleStyle: (style: SubtitleStyleConfig) => Promise<void>;
  setSubtitleFontSize: (size: number) => Promise<void>;
  setSubtitleBackgroundColor: (color: string) => Promise<void>;
  setSubtitleBorderStyle: (
    style: "outline-and-shadow" | "background-box",
  ) => Promise<void>;
  setSubtitleAssOverride: (mode: "no" | "force") => Promise<void>;
  getAudioTracks: () => Promise<AudioTrack[]>;
  setAudioTrack: (trackId: number) => Promise<void>;
  getCurrentAudioTrack: () => Promise<number>;
  setZoomedToFill: (zoomed: boolean) => Promise<void>;
  isZoomedToFill: () => Promise<boolean>;
  getTechnicalInfo: () => Promise<TechnicalInfo>;
}

export type SubtitleTrack = {
  id: number;
  title?: string;
  lang?: string;
  codec?: string;
  external?: boolean;
  /** The exact URL or path an external track was loaded from. */
  externalFilename?: string;
  /** Not set by every demuxer. */
  ffIndex?: number;
  selected?: boolean;
};

export type AudioTrack = {
  id: number;
  title?: string;
  lang?: string;
  codec?: string;
  channels?: number;
  selected?: boolean;
};

export type TechnicalInfo = {
  videoWidth?: number;
  videoHeight?: number;
  videoCodec?: string;
  audioCodec?: string;
  fps?: number;
  videoBitrate?: number;
  audioBitrate?: number;
  cacheSeconds?: number;
  /** MiB, as is demuxerMaxBackBytes, read back from mpv. */
  demuxerMaxBytes?: number;
  demuxerMaxBackBytes?: number;
  cacheSecsLimit?: number;
  droppedFrames?: number;
  voDriver?: string;
  hwdec?: string;
  estimatedVfFps?: number;
  // Mostly ExoPlayer's from here.
  /** "SDR" | "HDR10" | "HDR10+" | "HLG" */
  hdrFormat?: string;
  colorSpace?: string;
  colorRange?: string;
  colorTransfer?: string;
  /** "hardware" (MediaCodec) or "software" (FFmpeg) */
  decoderType?: string;
  decoderName?: string;
  audioChannels?: number;
  audioSampleRate?: number;
  /** The container's codec tag, e.g. "hev1.2.4.L153.B0": Jellyfin checks its HEVC level cap against it. */
  videoCodecs?: string;
};
