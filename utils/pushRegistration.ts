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
): string | null =>
  serverUrl && userId && token
    ? `${serverUrl}|${userId}|${token}|${language ?? ""}|${posterServerUrl ?? ""}|${capabilities?.channels ?? 0}.${capabilities?.categories ?? 0}`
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
