/** The module's Cast support; the values are the strings native emits. */

export const CastState = {
  NO_DEVICES_AVAILABLE: "noDevicesAvailable",
  NOT_CONNECTED: "notConnected",
  CONNECTING: "connecting",
  CONNECTED: "connected",
} as const;
export type CastStateValue = (typeof CastState)[keyof typeof CastState];

export const PlayServicesState = {
  SUCCESS: "success",
  MISSING: "missing",
  UPDATING: "updating",
  UPDATE_REQUIRED: "updateRequired",
  DISABLED: "disabled",
  INVALID: "invalid",
} as const;
export type PlayServicesStateValue =
  (typeof PlayServicesState)[keyof typeof PlayServicesState];

export const CastMediaPlayerState = {
  UNKNOWN: "unknown",
  IDLE: "idle",
  PLAYING: "playing",
  PAUSED: "paused",
  BUFFERING: "buffering",
  LOADING: "loading",
} as const;
export type CastMediaPlayerStateValue =
  (typeof CastMediaPlayerState)[keyof typeof CastMediaPlayerState];

export interface CastDevice {
  deviceId: string;
  friendlyName: string;
  modelName: string | null;
  /** False for a receiver without a screen: a speaker or a speaker group. */
  videoOut: boolean;
}

export interface CastSessionInfo {
  id: string;
  device: CastDevice | null;
}

export type CastSessionEvent =
  | "starting"
  | "started"
  | "startFailed"
  | "suspended"
  | "resuming"
  | "resumed"
  | "ending"
  | "ended";

export interface CastSessionEventPayload {
  event: CastSessionEvent;
  sessionId: string | null;
  /** Null when this phone asked for the stop or disconnect. */
  error: string | null;
  /**
   * An `ended` from a disconnect without stop: the TV still plays only if this
   * session joined a receiver app it did not launch.
   */
  withoutStop?: boolean;
}

export interface CastMediaMetadata {
  title: string | null;
  subtitle: string | null;
}

export interface CastMediaInfo {
  contentId: string | null;
  /** What the receiver put on its media: item id, play session, play method. */
  customData: Record<string, unknown> | null;
  metadata: CastMediaMetadata | null;
}

export interface CastMediaStatus {
  playerState: CastMediaPlayerStateValue;
  currentItemId: number | null;
  streamPosition: number;
  playbackRate: number;
  volume: number;
  isMuted: boolean;
  mediaInfo: CastMediaInfo | null;
  customData: Record<string, unknown> | null;
}

export type ReceiverMessage = Record<string, unknown> | string;

export interface CastChannel {
  namespace: string;
  /** Whether the receiver had the namespace open when the channel was added. */
  connected: boolean;
  sendMessage(message: ReceiverMessage): Promise<void>;
  remove(): Promise<void>;
}

export interface CastClient {
  sessionId: string;
  getMediaStatus(): Promise<CastMediaStatus | null>;
  onMediaStatusUpdated(
    listener: (status: CastMediaStatus | null) => void,
  ): CastSubscription;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  seek(positionSeconds: number): Promise<void>;
}

export interface CastSubscription {
  remove(): void;
}

export type RemoteTargetPhase = "none" | "connecting" | "connected" | "ending";

/** Only Cast targets exist so far. */
export type RemoteTargetKind = "cast" | "playon" | "airplay" | "local";

export interface RemoteTarget {
  kind: RemoteTargetKind;
  /** The id discovery lists: CastDevice.deviceId for a Cast target. */
  id: string;
  name: string;
  capabilities: { volume: boolean };
}

/** Held natively and follows the SDK; JS only asks to connect or disconnect. */
export interface RemoteTargetState {
  state: RemoteTargetPhase;
  target: RemoteTarget | null;
  /** The SDK is reaching a session it lost, or one it resumes after a relaunch. */
  reconnecting: boolean;
  /** Why the last session ended or a request was refused; null when the user ended it. */
  error: string | null;
  /** 0 to 1, as the SDK last reported it. */
  volume: number | null;
  /** On Android the playing stream is what is muted, not the device. */
  muted: boolean;
  /** CastStatusCodes on Android, GCKErrorCode on iOS; null for a refusal of native's own. */
  errorCode: number | null;
  /** May not be the target: a refused switch keeps the one that holds. */
  failedTarget: RemoteTarget | null;
}

export const NO_REMOTE_TARGET: RemoteTargetState = Object.freeze({
  state: "none",
  target: null,
  reconnecting: false,
  error: null,
  volume: null,
  muted: false,
  errorCode: null,
  failedTarget: null,
});

/** Same keys as OutputPickerStrings.kt and OutputPickerStrings.swift. */
export type OutputPickerStringKey =
  | "title"
  | "thisPhone"
  | "thisTablet"
  | "playing"
  | "castCaption"
  | "searching"
  | "noDevices"
  | "playServicesMissing"
  | "playServicesUpdate"
  | "playServicesAction"
  | "connecting"
  | "cancel"
  | "connected"
  | "reconnecting"
  | "change"
  | "mute"
  | "unmute"
  | "volume"
  | "remote"
  | "stopPlayback"
  | "disconnect"
  | "deviceGone"
  | "receiverUnavailable"
  | "network"
  | "failed"
  | "airPlay"
  | "airPlayCaption";

export type OutputPickerStrings = Record<OutputPickerStringKey, string>;

/** Window coordinates as measureInWindow gives them: points on iOS, dp on Android. */
export interface OutputPickerAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OutputPickerOptions {
  /** A missing key falls back to English. */
  strings: Partial<OutputPickerStrings>;
  /** Where a wide window's popover points; centred without one. */
  anchor?: OutputPickerAnchor | null;
  /** `findNodeHandle` of the button, followed on rotate or resize; `anchor` is the fallback. */
  anchorTag?: number | null;
  playingHere?: string | null;
}

/** Sent after the sheet has closed. */
export type OutputPickerAction = "remote";

export type CastNativeEvents = {
  onCastStateChanged: (payload: { state: CastStateValue }) => void;
  onDevicesChanged: (payload: { devices: CastDevice[] }) => void;
  onSessionEvent: (payload: CastSessionEventPayload) => void;
  onMediaStatusChanged: (payload: { status: CastMediaStatus | null }) => void;
  /** The raw string the receiver sent; parsing is the caller's. */
  onReceiverMessage: (payload: { namespace: string; message: string }) => void;
  /** Sent on change only: read remoteTarget() once when subscribing. */
  onRemoteTargetChanged: (payload: RemoteTargetState) => void;
  onOutputPickerAction: (payload: { action: OutputPickerAction }) => void;
};
