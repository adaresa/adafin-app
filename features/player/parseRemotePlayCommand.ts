import type { PlayRequest } from "./playRequest";

const optionalNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

// The server expands containers into their items (SessionManager.SendPlayCommand).
// Neither player has a queue, so only the StartIndex item is read.
export const parseRemotePlayCommand = (
  command: unknown,
): PlayRequest | null => {
  const data = (command ?? {}) as Record<string, unknown>;
  const itemIds: unknown[] = Array.isArray(data.ItemIds) ? data.ItemIds : [];

  const startIndex = optionalNumber(data.StartIndex);
  const itemId =
    (startIndex !== undefined ? itemIds[startIndex] : undefined) ?? itemIds[0];
  if (typeof itemId !== "string" || !itemId) return null;

  return {
    itemId,
    audioIndex: optionalNumber(data.AudioStreamIndex),
    subtitleIndex: optionalNumber(data.SubtitleStreamIndex),
    mediaSourceId:
      typeof data.MediaSourceId === "string" && data.MediaSourceId
        ? data.MediaSourceId
        : undefined,
    offline: false,
    playbackPositionTicks: optionalNumber(data.StartPositionTicks),
  };
};
