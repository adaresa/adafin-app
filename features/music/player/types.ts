import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { MusicRepeatMode } from "@/utils/jellyfin/playbackModes";
import type { Track } from "./trackPlayer";

export type RepeatMode = MusicRepeatMode;

export interface TrackMediaInfo {
  mediaSource: MediaSourceInfo | null;
  isTranscoding: boolean;
}

export interface PreparedTrack {
  track: Track;
  sessionId: string | null;
  mediaSource: MediaSourceInfo | null;
  isTranscoding: boolean;
  mediaInfo: TrackMediaInfo | null;
}

export interface MusicPlayerState {
  currentTrack: BaseItemDto | null;
  queue: BaseItemDto[];
  /** The order before shuffle. */
  originalQueue: BaseItemDto[];
  queueIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  loadingTrackId: string | null;
  progress: number;
  duration: number;
  streamUrl: string | null;
  playSessionId: string | null;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  mediaSource: MediaSourceInfo | null;
  isTranscoding: boolean;
  trackMediaInfoMap: Record<string, TrackMediaInfo>;
}

export interface MusicPlayerContextType extends MusicPlayerState {
  /** The native player exists. Nothing may poll it before this is true. */
  isPlayerReady: boolean;

  playTrack: (track: BaseItemDto, queue?: BaseItemDto[]) => void;
  playQueue: (queue: BaseItemDto[], startIndex?: number) => void;
  playAlbum: (albumId: string, startIndex?: number) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  pause: () => void;
  resume: () => void;
  togglePlayPause: () => void;
  next: () => void;
  previous: () => void;
  seek: (position: number) => void;
  stop: () => void;

  addToQueue: (tracks: BaseItemDto | BaseItemDto[]) => void;
  playNext: (tracks: BaseItemDto | BaseItemDto[]) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (fromIndex: number, toIndex: number) => void;
  reorderQueue: (newQueue: BaseItemDto[]) => void;
  clearQueue: () => void;
  jumpToIndex: (index: number) => void;
  /** Not while a Cast receiver plays the queue: it has no command to remove, move or shuffle. */
  canEditQueue: boolean;

  setRepeatMode: (mode: RepeatMode) => void;
  toggleShuffle: () => void;

  setProgress: (progress: number) => void;
  setDuration: (duration: number) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  reportProgress: () => void;
  onTrackEnd: () => void;
  syncFromTrackPlayer: () => void;
  /** Where the native player was in a track as it moved off it, in seconds. */
  trackLeftAt: (trackId: string, seconds: number) => void;
  triggerLookahead: () => void;
}

export const defaultState: MusicPlayerState = {
  currentTrack: null,
  queue: [],
  originalQueue: [],
  queueIndex: 0,
  isPlaying: false,
  isLoading: false,
  loadingTrackId: null,
  progress: 0,
  duration: 0,
  streamUrl: null,
  playSessionId: null,
  repeatMode: "off",
  shuffleEnabled: false,
  mediaSource: null,
  isTranscoding: false,
  trackMediaInfoMap: {},
};

export type SetMusicState = Dispatch<SetStateAction<MusicPlayerState>>;

/** Refs the layers share; read at call time so async work sees the latest. */
export interface MusicPlayerCore {
  /** One setup promise for every caller that needs the native player. */
  playerSetup: MutableRefObject<Promise<void> | null>;
  playerReady: MutableRefObject<boolean>;
  /** The account the player belongs to, as `serverId:userId`. */
  sessionKey: MutableRefObject<string | null>;
  /** Moves on at an account switch or a stop: work in flight for before drops. */
  sessionGeneration: MutableRefObject<number>;
  /** A start still waiting on the player loses to the next one. */
  startSequence: MutableRefObject<number>;
  progress: MutableRefObject<number>;
  /** Which start put the spinner up: two starts of one track share its id. */
  loadingStartSeq: MutableRefObject<number>;
  /** The start still on its way to playing on the phone, if any. */
  phoneStart: MutableRefObject<number | null>;
  /** A jump loaded a track ahead of the background load. Inside editNativeQueue only. */
  loadedOutOfOrder: MutableRefObject<boolean>;
  /** Moves on whenever the native queue is dropped: its background load stops. */
  queueGeneration: MutableRefObject<number>;
  /** The server lists the phone playing: from a start to a new queue, stop or hand-off. */
  phoneSessionOpen: MutableRefObject<boolean>;
  /** A current track with a stream: a restored queue has none and stays quiet. */
  hasLiveTrack: MutableRefObject<boolean>;
}

/** What every layer reads: the shared refs, the state and the session's values. */
export interface MusicEnv {
  core: MusicPlayerCore;
  api: Api | null;
  userId: string | undefined;
  preferLocalAudio: boolean | undefined;
  isOffline: boolean;
  state: MusicPlayerState;
  setState: SetMusicState;
}
