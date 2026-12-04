import { SYNCPLAY_READY_TOLERANCE_TICKS } from "@/constants/SyncPlay";
import type {
  SyncPlayCommand,
  SyncPlayPlayerState,
  SyncPlayQueue,
  SyncPlayQueueItem,
  SyncPlaySnapshot,
  SyncPlayTransport,
} from "./types";

// Pure pieces of the SyncPlay protocol: parsing and checking what the server
// sends, and the arithmetic the controller runs on it.

const TICKS_PER_MS = 10_000;

export const time = (value: unknown): number =>
  typeof value === "string" ? Date.parse(value) : Number.NaN;
export const ticks = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : 0;

export const initialSyncPlaySnapshot = (): SyncPlaySnapshot => ({
  group: null,
  groups: [],
  connected: false,
  busy: false,
  error: null,
  groupState: null,
  playlist: [],
  playingItemIndex: -1,
  currentPlaylistItemId: null,
  repeatMode: "RepeatNone",
  shuffleMode: "Sorted",
  ignoreWait: false,
  watching: true,
  hasNext: false,
  hasPrevious: false,
  clockOffsetMs: 0,
  pingMs: 0,
});

export const REPEAT_MODES = ["RepeatNone", "RepeatOne", "RepeatAll"];
export const SHUFFLE_MODES = ["Sorted", "Shuffle"];

/** Group update types that answer a request with an error, by error key. */
export const GROUP_ERRORS: Record<string, string> = {
  CreateGroupDenied: "create_denied",
  JoinGroupDenied: "join_denied",
  GroupDoesNotExist: "group_missing",
  LibraryAccessDenied: "library_denied",
  SyncPlayIsDisabled: "disabled",
};

// Request errors use Guid.Empty when Jellyfin cannot resolve a group.
export const isUnscopedGroupId = (groupId?: string) =>
  !groupId || /^0+$/.test(groupId.replaceAll("-", ""));

/** A queue the controller can follow: well formed, with unique entry ids. */
export function isValidQueue(queue: SyncPlayQueue) {
  if (
    !Array.isArray(queue.Playlist) ||
    !Number.isInteger(queue.PlayingItemIndex) ||
    queue.PlayingItemIndex < -1 ||
    queue.PlayingItemIndex >= queue.Playlist.length ||
    (queue.RepeatMode !== undefined &&
      !REPEAT_MODES.includes(queue.RepeatMode)) ||
    (queue.ShuffleMode !== undefined &&
      !SHUFFLE_MODES.includes(queue.ShuffleMode)) ||
    !Number.isFinite(time(queue.LastUpdate))
  )
    return false;
  if (queue.Playlist.some((item) => !item?.ItemId || !item.PlaylistItemId))
    return false;
  return (
    new Set(queue.Playlist.map((item) => item.PlaylistItemId)).size ===
    queue.Playlist.length
  );
}

/** Queue reasons that restart playback even on the same entry. */
export const RESTART_REASONS = [
  "NewPlaylist",
  "NextItem",
  "PreviousItem",
  "SetCurrentItem",
];

/** What a queue sets in the snapshot. Modes it leaves out are kept. */
export function queuePatch(
  queue: SyncPlayQueue,
  current: SyncPlayQueueItem | null,
  snapshot: SyncPlaySnapshot,
): Partial<SyncPlaySnapshot> {
  const repeatMode =
    queue.RepeatMode ??
    (queue.Reason === "NewPlaylist" ? "RepeatNone" : snapshot.repeatMode);
  const shuffleMode =
    queue.ShuffleMode ??
    (queue.Reason === "NewPlaylist" ? "Sorted" : snapshot.shuffleMode);
  const repeats = repeatMode !== "RepeatNone";
  return {
    playlist: queue.Playlist.map((item) => ({ ...item })),
    playingItemIndex: queue.PlayingItemIndex,
    currentPlaylistItemId: current?.PlaylistItemId ?? null,
    repeatMode,
    shuffleMode,
    hasNext:
      !!current &&
      (repeats || queue.PlayingItemIndex < queue.Playlist.length - 1),
    hasPrevious: !!current && (repeats || queue.PlayingItemIndex > 0),
  };
}

export const SYNCPLAY_COMMANDS = ["Pause", "Unpause", "Seek", "Stop"];

export const isSameCommand = (a: SyncPlayCommand, b: SyncPlayCommand) =>
  a.Command === b.Command &&
  a.When === b.When &&
  a.PositionTicks === b.PositionTicks &&
  a.PlaylistItemId === b.PlaylistItemId;

/** Whether the player no longer matches a command it was given. */
export function commandNeedsCorrection(
  command: SyncPlayCommand,
  state: SyncPlayPlayerState,
) {
  const mismatch =
    Math.abs(state.positionTicks - ticks(command.PositionTicks)) >
    SYNCPLAY_READY_TOLERANCE_TICKS;
  return command.Command === "Unpause"
    ? !state.isPlaying
    : command.Command === "Stop"
      ? !!state.itemId
      : state.isPlaying || mismatch;
}

/** Where the group is now: an Unpause run late has moved on since When. */
export function estimatePosition(
  command: SyncPlayCommand,
  clockOffsetMs: number,
) {
  return (
    ticks(command.PositionTicks) +
    (command.Command === "Unpause"
      ? Math.max(0, Date.now() + clockOffsetMs - time(command.When)) *
        TICKS_PER_MS
      : 0)
  );
}

export interface ClockSample {
  offset: number;
  delay: number;
}

/** One TimeSync round trip, without the server's processing time. */
export function clockSample(
  sent: number,
  received: number,
  response: Awaited<ReturnType<SyncPlayTransport["getTime"]>>,
): ClockSample {
  const serverReceived = time(response.RequestReceptionTime);
  const serverSent = time(response.ResponseTransmissionTime);
  if (!Number.isFinite(serverReceived) || !Number.isFinite(serverSent))
    throw new Error("Invalid server time");
  const delay = Math.max(0, received - sent - (serverSent - serverReceived));
  return {
    offset: (serverReceived - sent + (serverSent - received)) / 2,
    delay,
  };
}

/** The sample with the lowest delay is the most accurate. */
export const bestClockSample = (samples: ClockSample[]) =>
  [...samples].sort((a, b) => a.delay - b.delay)[0];
