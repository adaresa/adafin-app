import {
  GeneralCommandType,
  PlaybackOrder,
  RepeatMode,
  type SessionInfoDto,
} from "@jellyfin/sdk/lib/generated-client/models";

export type MusicRepeatMode = "off" | "all" | "one";

/** jellyfin-web's `SetShuffleQueue` words, not `PlaybackOrder`: forwarded untouched. */
export const ShuffleMode = {
  Sorted: "Sorted",
  Shuffle: "Shuffle",
} as const;
export type ShuffleMode = (typeof ShuffleMode)[keyof typeof ShuffleMode];

const REPEAT_MODE_BY_MUSIC_MODE: Record<MusicRepeatMode, RepeatMode> = {
  off: RepeatMode.RepeatNone,
  all: RepeatMode.RepeatAll,
  one: RepeatMode.RepeatOne,
};

export const toJellyfinRepeatMode = (mode: MusicRepeatMode): RepeatMode =>
  REPEAT_MODE_BY_MUSIC_MODE[mode];

export const toPlaybackOrder = (shuffleEnabled: boolean): PlaybackOrder =>
  shuffleEnabled ? PlaybackOrder.Shuffle : PlaybackOrder.Default;

export type PlaybackModeChange =
  | { repeatMode: MusicRepeatMode }
  | { shuffleEnabled: boolean };

/** Null for other commands and for an unknown value, rather than a guess. */
export const parsePlaybackModeCommand = (
  data: unknown,
): PlaybackModeChange | null => {
  const command = data as
    | { Name?: unknown; Arguments?: Record<string, unknown> | null }
    | null
    | undefined;

  if (command?.Name === GeneralCommandType.SetRepeatMode) {
    const requested = command.Arguments?.RepeatMode;
    const match = (
      Object.entries(REPEAT_MODE_BY_MUSIC_MODE) as [
        MusicRepeatMode,
        RepeatMode,
      ][]
    ).find(([, mode]) => mode === requested);
    return match ? { repeatMode: match[0] } : null;
  }

  if (command?.Name === GeneralCommandType.SetShuffleQueue) {
    const requested = command.Arguments?.ShuffleMode;
    if (requested === ShuffleMode.Shuffle) return { shuffleEnabled: true };
    if (requested === ShuffleMode.Sorted) return { shuffleEnabled: false };
  }

  return null;
};

/** The repeat button's order, as jellyfin-web's. */
const REPEAT_CYCLE: RepeatMode[] = [
  RepeatMode.RepeatNone,
  RepeatMode.RepeatAll,
  RepeatMode.RepeatOne,
];

/** A session that never reported a repeat mode is not repeating. */
export const nextRepeatMode = (
  current: RepeatMode | null | undefined,
): RepeatMode =>
  REPEAT_CYCLE[
    (REPEAT_CYCLE.indexOf(current ?? RepeatMode.RepeatNone) + 1) %
      REPEAT_CYCLE.length
  ];

/** What the video player takes besides the playstate commands. */
const VIDEO_COMMANDS: GeneralCommandType[] = [
  GeneralCommandType.SetAudioStreamIndex,
  GeneralCommandType.SetSubtitleStreamIndex,
];

/** Remotes show a button per listed command; TV has no music player. */
export const supportedCommands = (
  isTV: boolean,
  volumeSteps = false,
): GeneralCommandType[] => [
  GeneralCommandType.Play,
  ...VIDEO_COMMANDS,
  ...(volumeSteps
    ? [GeneralCommandType.VolumeUp, GeneralCommandType.VolumeDown]
    : []),
  ...(isTV
    ? []
    : [GeneralCommandType.SetRepeatMode, GeneralCommandType.SetShuffleQueue]),
];

export const sessionSupportsCommand = (
  session: SessionInfoDto,
  command: GeneralCommandType,
): boolean => session.SupportedCommands?.includes(command) ?? false;
