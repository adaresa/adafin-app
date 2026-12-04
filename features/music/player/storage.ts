import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { storage } from "@/utils/mmkv";
import type { RepeatMode } from "./types";

// Storage failures are swallowed throughout: a lost queue is not worth a crash.
export const STORAGE_KEYS = {
  QUEUE: "music_player_queue",
  QUEUE_INDEX: "music_player_queue_index",
  REPEAT_MODE: "music_player_repeat_mode",
  SHUFFLE_ENABLED: "music_player_shuffle_enabled",
  CURRENT_PROGRESS: "music_player_progress",
  /** `serverId:userId` of the account the persisted queue belongs to. */
  QUEUE_OWNER: "music_player_queue_owner",
} as const;

// Same server, other user is a different queue.
export const sessionKeyFor = (
  user?: { Id?: string | null; ServerId?: string | null } | null,
) => (user?.Id ? `${user.ServerId ?? ""}:${user.Id}` : null);

export const saveQueueToStorage = (
  queue: BaseItemDto[],
  queueIndex: number,
  owner: string | null,
) => {
  try {
    storage.set(STORAGE_KEYS.QUEUE, JSON.stringify(queue));
    storage.set(STORAGE_KEYS.QUEUE_INDEX, queueIndex.toString());
    if (owner) storage.set(STORAGE_KEYS.QUEUE_OWNER, owner);
  } catch {}
};

export const loadQueueFromStorage = (): {
  queue: BaseItemDto[];
  queueIndex: number;
} | null => {
  try {
    const queueJson = storage.getString(STORAGE_KEYS.QUEUE);
    const indexStr = storage.getString(STORAGE_KEYS.QUEUE_INDEX);

    if (queueJson && indexStr) {
      const queue = JSON.parse(queueJson) as BaseItemDto[];
      const queueIndex = parseInt(indexStr, 10);
      if (queue.length > 0 && queueIndex >= 0 && queueIndex < queue.length) {
        return { queue, queueIndex };
      }
    }
  } catch {}
  return null;
};

export const clearPersistedQueue = () => {
  // Per key: one failing removal must not leave the others behind.
  for (const key of [
    STORAGE_KEYS.QUEUE,
    STORAGE_KEYS.QUEUE_INDEX,
    STORAGE_KEYS.CURRENT_PROGRESS,
    STORAGE_KEYS.QUEUE_OWNER,
  ]) {
    try {
      storage.remove(key);
    } catch {}
  }
};

export const loadQueueOwner = (): string | null => {
  try {
    return storage.getString(STORAGE_KEYS.QUEUE_OWNER) ?? null;
  } catch {
    return null;
  }
};

export const loadRepeatMode = (): RepeatMode => {
  try {
    const mode = storage.getString(STORAGE_KEYS.REPEAT_MODE);
    if (mode === "off" || mode === "all" || mode === "one") {
      return mode;
    }
  } catch {}
  return "off";
};

export const loadShuffleEnabled = (): boolean => {
  try {
    return storage.getBoolean(STORAGE_KEYS.SHUFFLE_ENABLED) ?? false;
  } catch {
    return false;
  }
};

export const saveProgress = (progress: number) => {
  try {
    storage.set(STORAGE_KEYS.CURRENT_PROGRESS, progress.toString());
  } catch {}
};

export const loadProgress = (): number => {
  try {
    const progressStr = storage.getString(STORAGE_KEYS.CURRENT_PROGRESS);
    if (progressStr) {
      return parseFloat(progressStr);
    }
  } catch {}
  return 0;
};
