import { PUSH_ROUTE_RETRY_MS } from "@/constants/Notifications";
import { storage } from "@/utils/mmkv";

/**
 * The registration posts once per key: sign in changes the api and user twice within a
 * second, and the plugin answers a duplicate post with a 500. Language, poster address
 * and capabilities are in the key because the plugin uses them per device. Null means
 * signed out, so signing in again posts again.
 */
export const pushRegistrationKey = (
  serverUrl: string | null | undefined,
  userId: string | undefined,
  token: string | undefined,
  language?: string | undefined,
  posterServerUrl?: string | undefined,
  capabilities?: { channels: number; categories: number },
  devicePath?: string,
): string | null =>
  serverUrl && userId && token
    ? `${serverUrl}|${userId}|${token}|${language ?? ""}|${posterServerUrl ?? ""}|${capabilities?.channels ?? 0}.${capabilities?.categories ?? 0}|${devicePath ?? ""}`
    : null;

let pending: Promise<unknown> = Promise.resolve();

/**
 * Serializes registration writes: a post still in flight could land after the sign out's
 * delete and bring back a row that nothing removes.
 */
export const inRegistrationOrder = <T>(write: () => Promise<T>): Promise<T> => {
  const next = pending.then(write, write);
  pending = next.catch(() => undefined);
  return next;
};

export const WITHOUT_PUSH_ROUTE_KEY = "push.withoutDeviceRoute";

/** The HTTP status of a failed plugin call, when the server answered. */
export const statusOf = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } } | undefined)?.response?.status;

const readWithoutPushRoute = (): Record<string, number> => {
  try {
    const parsed: unknown = JSON.parse(
      storage.getString(WITHOUT_PUSH_ROUTE_KEY) ?? "{}",
    );
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
};

/**
 * True while a server is known to answer 404 for the device route: no plugin
 * there takes push devices, so nothing is posted until the retry time.
 * Kept across launches, by server address and route.
 */
export const hasNoPushRoute = (
  serverUrl: string,
  devicePath: string,
  now = Date.now(),
): boolean => (readWithoutPushRoute()[`${serverUrl}${devicePath}`] ?? 0) > now;

export const markNoPushRoute = (
  serverUrl: string,
  devicePath: string,
  now = Date.now(),
): void => {
  const kept = Object.fromEntries(
    Object.entries(readWithoutPushRoute()).filter(
      ([, at]) => typeof at === "number" && at > now,
    ),
  );
  storage.set(
    WITHOUT_PUSH_ROUTE_KEY,
    JSON.stringify({
      ...kept,
      [`${serverUrl}${devicePath}`]: now + PUSH_ROUTE_RETRY_MS,
    }),
  );
};
