import {
  GeneralCommandType,
  type SessionInfoDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { sessionSupportsCommand } from "@/utils/jellyfin/playbackModes";
import { msToTicks } from "@/utils/time";

/** How long a press is shown before the device confirms it. */
export const PENDING_MS = 6000;
/** Nearer than this, the device is where the remote sent it. */
const ARRIVED_TICKS = msToTicks(4000);

export type RemoteSession = SessionInfoDto & {
  Id: string;
  NowPlayingItem: NonNullable<SessionInfoDto["NowPlayingItem"]>;
};

/** What the device last said, and when. */
export interface RemoteSnapshot {
  session: RemoteSession;
  at: number;
  /** Set between two videos: it plays nothing, and may be about to. */
  between?: boolean;
}

interface Press<T> {
  value: T;
  at: number;
}

/** What was pressed here and the device has not confirmed yet. */
export interface PendingPresses {
  paused?: Press<boolean>;
  positionTicks?: Press<number>;
  audioIndex?: Press<number>;
  subtitleIndex?: Press<number>;
}

export interface RemotePlayback {
  paused: boolean;
  positionTicks: number;
  durationTicks: number;
  audioIndex: number | undefined;
  subtitleIndex: number;
}

const isVideoSession = (session: SessionInfoDto): session is RemoteSession =>
  !!session.Id &&
  !!session.NowPlayingItem?.Id &&
  session.NowPlayingItem.MediaType !== "Audio" &&
  session.NowPlayingItem.Type !== "Audio";

/**
 * The device to be a remote for: the one this phone sent something to, else
 * the one shown now, else another of the same person's, a playing one first. The
 * server's own order changes with every report. An administrator's list holds
 * everyone's, and what others watch is not theirs to see over the tabs.
 */
export const pickRemoteSession = (
  sessions: readonly SessionInfoDto[],
  {
    userId,
    deviceId,
    sentTo,
    current,
  }: {
    userId?: string;
    deviceId?: string;
    sentTo?: string | null;
    /** The session shown now. */
    current?: string;
  },
): RemoteSession | undefined => {
  const rank = (session: RemoteSession) =>
    (session.Id === sentTo ? 4 : 0) +
    (session.Id === current ? 2 : 0) +
    (session.PlayState?.IsPaused ? 0 : 1);
  return sessions
    .filter(isVideoSession)
    .filter(
      (session) =>
        session.SupportsRemoteControl === true &&
        session.DeviceId !== deviceId &&
        (session.UserId === userId || session.Id === sentTo),
    )
    .sort((a, b) => rank(b) - rank(a))[0];
};

const fresh = <T>(press: Press<T> | undefined, now: number) =>
  press && now - press.at < PENDING_MS ? press : undefined;

/** What to show now: the device's word, with what was just pressed over it. */
export const remotePlayback = (
  { session, at, between }: RemoteSnapshot,
  pending: PendingPresses,
  now: number,
): RemotePlayback => {
  const state = session.PlayState;
  const durationTicks = session.NowPlayingItem.RunTimeTicks ?? 0;
  const paused =
    fresh(pending.paused, now)?.value ?? (between || !!state?.IsPaused);
  const from = fresh(pending.positionTicks, now) ?? {
    value: state?.PositionTicks ?? 0,
    at,
  };
  const played = paused ? 0 : msToTicks(Math.max(0, now - from.at));
  const positionTicks = Math.max(0, from.value + played);
  return {
    paused,
    positionTicks: durationTicks
      ? Math.min(positionTicks, durationTicks)
      : positionTicks,
    durationTicks,
    audioIndex:
      fresh(pending.audioIndex, now)?.value ??
      state?.AudioStreamIndex ??
      undefined,
    subtitleIndex:
      fresh(pending.subtitleIndex, now)?.value ??
      state?.SubtitleStreamIndex ??
      SUBTITLES_OFF,
  };
};

/** The presses the device's new word does not answer yet. */
export const stillPending = (
  pending: PendingPresses,
  session: RemoteSession,
  now: number,
): PendingPresses => {
  const state = session.PlayState;
  const paused = fresh(pending.paused, now);
  const position = fresh(pending.positionTicks, now);
  const audio = fresh(pending.audioIndex, now);
  const subtitle = fresh(pending.subtitleIndex, now);
  const expected =
    position &&
    position.value +
      ((paused?.value ?? state?.IsPaused) ? 0 : msToTicks(now - position.at));
  return {
    paused: paused?.value === !!state?.IsPaused ? undefined : paused,
    positionTicks:
      expected !== undefined &&
      Math.abs((state?.PositionTicks ?? 0) - expected) <= ARRIVED_TICKS
        ? undefined
        : position,
    audioIndex:
      audio?.value === (state?.AudioStreamIndex ?? undefined)
        ? undefined
        : audio,
    subtitleIndex:
      subtitle?.value === (state?.SubtitleStreamIndex ?? SUBTITLES_OFF)
        ? undefined
        : subtitle,
  };
};

export interface RemoteAbilities {
  skip: boolean;
  episodes: boolean;
  audio: boolean;
  subtitles: boolean;
  volume: boolean;
  /** An Adafin from before it took these commands: it would ignore them. */
  needsUpdate: boolean;
}

export const remoteAbilities = (session: RemoteSession): RemoteAbilities => {
  const audio = sessionSupportsCommand(
    session,
    GeneralCommandType.SetAudioStreamIndex,
  );
  const subtitles = sessionSupportsCommand(
    session,
    GeneralCommandType.SetSubtitleStreamIndex,
  );
  const needsUpdate = session.Client === ADAFIN_CLIENT_NAME && !subtitles;
  return {
    skip: session.PlayState?.CanSeek === true && !needsUpdate,
    episodes: session.NowPlayingItem.Type === "Episode" && !needsUpdate,
    audio,
    subtitles,
    volume: sessionSupportsCommand(session, GeneralCommandType.VolumeUp),
    needsUpdate,
  };
};
