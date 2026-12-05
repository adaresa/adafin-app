import { OFFLINE_PROGRESS_PENDING_KEY } from "@/constants/Downloads";
import { storage } from "@/utils/mmkv";

/**
 * Keyed by user: downloads have no owner, and local progress is shared by every
 * account on the device. Each item keeps the LastPlayedDate it was saved with.
 */
export type OfflineProgress = Record<string, string>;
type PendingByUser = Record<string, OfflineProgress>;

const isStringRecord = (value: unknown): value is OfflineProgress =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.values(value).every((stamp) => typeof stamp === "string");

const read = (): PendingByUser => {
  const raw = storage.getString(OFFLINE_PROGRESS_PENDING_KEY);
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  // Dropped rather than thrown in the playback save path.
  const pending: PendingByUser = {};
  for (const [userId, items] of Object.entries(parsed)) {
    if (isStringRecord(items)) pending[userId] = items;
  }
  return pending;
};

const write = (pending: PendingByUser) => {
  const users = Object.keys(pending).filter(
    (id) => Object.keys(pending[id]).length > 0,
  );
  if (users.length === 0) {
    storage.remove(OFFLINE_PROGRESS_PENDING_KEY);
    return;
  }
  storage.set(
    OFFLINE_PROGRESS_PENDING_KEY,
    JSON.stringify(Object.fromEntries(users.map((id) => [id, pending[id]]))),
  );
};

export const markOfflineProgress = (
  userId: string,
  itemId: string,
  lastPlayed: string,
) => {
  const pending = read();
  pending[userId] = { ...pending[userId], [itemId]: lastPlayed };
  write(pending);
};

/** A record saved again since, by any account, is not this user's to send. */
export const isQueuedSave = (
  recordLastPlayed: string | null | undefined,
  stamp: string,
) => recordLastPlayed === stamp;

export const getOfflineProgress = (userId: string): OfflineProgress =>
  read()[userId] ?? {};

/** Each only while unchanged: progress saved since the read waits for the next sync. */
export const clearOfflineProgress = (
  userId: string,
  entries: OfflineProgress,
) => {
  const pending = read();
  const items = { ...pending[userId] };
  for (const [itemId, stamp] of Object.entries(entries)) {
    if (items[itemId] === stamp) delete items[itemId];
  }
  pending[userId] = items;
  write(pending);
};
