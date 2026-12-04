/**
 * What the app knows about manhwa access right now, as atoms for the UI.
 *
 * The session object (and with it the session ID) is held in an atom so
 * screens can make requests through it; nothing here is persisted except
 * whether this profile was last allowed in, which only decides whether the
 * tab is drawn on a cold start before access first settles.
 */
import { atom } from "jotai";
import {
  MANHWA_ACCESS_STORAGE_KEY,
  MANHWA_CONCURRENCY_DEFAULT,
} from "@/constants/Manhwa";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { currentCapabilitiesAtom } from "@/utils/capabilities/atoms";
import { serverKey } from "@/utils/capabilities/parse";
import { storage } from "@/utils/mmkv";
import { api2Source } from "../source/api2";
import type { ManhwaSource } from "../source/types";
import { Limiter } from "./limiter";
import type { ManhwaAccess, ManhwaTransport } from "./transport";

/** Every manhwa request of this app shares it; capabilities set its size. */
export const manhwaLimiter = new Limiter(MANHWA_CONCURRENCY_DEFAULT);

export const manhwaFeatureAtom = atom(
  (get) => get(currentCapabilitiesAtom)?.manhwa,
);

/**
 * The same source object while its routes stay the same: a capabilities
 * refresh (every foreground) answers with an equal feature, and the reader's
 * and prefetch's effects should not run again for it.
 */
const sameByKey = () => {
  let last: ManhwaSource | undefined;
  return (next: ManhwaSource | undefined) => {
    if (next && last?.key === next.key) return last;
    last = next;
    return next;
  };
};

const keepSource = sameByKey();

/**
 * The manhwa source of the signed-in server. Undefined while manhwa is not
 * offered.
 */
export const manhwaSourceAtom = atom<ManhwaSource | undefined>((get) => {
  const feature = get(manhwaFeatureAtom);
  const api = get(apiAtom);
  return keepSource(
    feature && api?.basePath ? api2Source(feature, api) : undefined,
  );
});

export const manhwaSessionAtom = atom<ManhwaTransport | null>(null);

/** The access state, with the session generation so a renewal re-renders. */
export const manhwaAccessAtom = atom<{
  access: ManhwaAccess;
  generation: number;
}>({ access: { state: "connecting" }, generation: 0 });

export type LastAccess = "enabled" | "not_enabled";

const loadLastAccess = (): Record<string, LastAccess> => {
  try {
    const raw = storage.getString(MANHWA_ACCESS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, LastAccess>)
      : {};
  } catch {
    return {};
  }
};

const lastAccessAtom = atom<Record<string, LastAccess>>(loadLastAccess());

const accessKey = (serverUrl: string, userId: string) =>
  `${serverKey(serverUrl)}|${userId}`;

/** The definite answers are remembered; a transient one changes nothing. */
const lastAccessFor = (access: ManhwaAccess): LastAccess | undefined => {
  switch (access.state) {
    case "ready":
    case "unlinked":
      return "enabled";
    case "not_enabled":
      return "not_enabled";
    default:
      return undefined;
  }
};

export const recordLastAccessAtom = atom(
  null,
  (
    get,
    set,
    {
      serverUrl,
      userId,
      access,
    }: { serverUrl: string; userId: string; access: ManhwaAccess },
  ) => {
    const value = lastAccessFor(access);
    if (!value) return;
    const key = accessKey(serverUrl, userId);
    const before = get(lastAccessAtom);
    if (before[key] === value) return;
    const after = { ...before, [key]: value };
    set(lastAccessAtom, after);
    storage.set(MANHWA_ACCESS_STORAGE_KEY, JSON.stringify(after));
  },
);

/**
 * Whether the Manhwa tab is shown (app-v1-spec §1.3, §2.1):
 * - only when the server offers manhwa at an API this app speaks;
 * - hidden for a profile the server refuses;
 * - shown with a retry state while the service is unavailable, unless this
 *   profile was last refused;
 * - before the first answer, as it was last time, so a cold start does not
 *   flicker (and stays hidden for a profile never seen before).
 */
export const isManhwaTabVisible = (
  offered: boolean,
  access: ManhwaAccess["state"],
  lastKnown: LastAccess | undefined,
): boolean => {
  if (!offered) return false;
  switch (access) {
    case "ready":
    case "unlinked":
      return true;
    case "not_enabled":
    case "denied":
      return false;
    case "unavailable":
      return lastKnown !== "not_enabled";
    case "connecting":
      return lastKnown === "enabled";
  }
};

export const manhwaTabVisibleAtom = atom((get) => {
  const feature = get(manhwaFeatureAtom);
  const basePath = get(apiAtom)?.basePath;
  const userId = get(userAtom)?.Id;
  const lastKnown =
    basePath && userId
      ? get(lastAccessAtom)[accessKey(basePath, userId)]
      : undefined;
  return isManhwaTabVisible(
    Boolean(feature),
    get(manhwaAccessAtom).access.state,
    lastKnown,
  );
});
