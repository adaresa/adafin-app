/**
 * The capability answers this device has seen, per server, and the current
 * server's.
 *
 * Imported by `utils/atoms/settings.ts` for the Seerr URL, so this file must
 * not import settings, the providers or anything that does.
 */
import { atom } from "jotai";
import { CAPABILITIES_STORAGE_KEY } from "@/constants/Capabilities";
import { apiAtom } from "@/utils/atoms/api";
import { storage } from "@/utils/mmkv";
import {
  type Capabilities,
  type CapabilitiesOutcome,
  serverKey,
} from "./parse";

/** A definite answer: the document, or "this server has no Adafin extras". */
export type CachedCapabilities =
  | { kind: "document"; capabilities: Capabilities }
  | { kind: "none" };

export type CapabilitiesCache = Record<string, CachedCapabilities>;

const loadCache = (): CapabilitiesCache => {
  try {
    const raw = storage.getString(CAPABILITIES_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === "object" && parsed !== null
      ? (parsed as CapabilitiesCache)
      : {};
  } catch {
    return {};
  }
};

/** Read from disk at start-up, so a cold start draws the last known tabs. */
export const capabilitiesCacheAtom = atom<CapabilitiesCache>(loadCache());

/**
 * The cache with one outcome applied. A transient failure changes nothing:
 * the last definite answer stays, so a bridge restart never hides a tab.
 */
export const applyCapabilitiesOutcome = (
  cache: CapabilitiesCache,
  serverUrl: string,
  outcome: CapabilitiesOutcome,
): CapabilitiesCache => {
  if (outcome.kind === "transient") return cache;
  return { ...cache, [serverKey(serverUrl)]: outcome };
};

/** Records an outcome in the atom and on disk. */
export const recordCapabilitiesAtom = atom(
  null,
  (
    get,
    set,
    { serverUrl, outcome }: { serverUrl: string; outcome: CapabilitiesOutcome },
  ) => {
    const before = get(capabilitiesCacheAtom);
    const after = applyCapabilitiesOutcome(before, serverUrl, outcome);
    if (after === before) return;
    set(capabilitiesCacheAtom, after);
    storage.set(CAPABILITIES_STORAGE_KEY, JSON.stringify(after));
  },
);

/** The signed-in server's capabilities; undefined for video only or unknown. */
export const currentCapabilitiesAtom = atom<Capabilities | undefined>((get) => {
  const basePath = get(apiAtom)?.basePath;
  if (!basePath) return undefined;
  const entry = get(capabilitiesCacheAtom)[serverKey(basePath)];
  return entry?.kind === "document" ? entry.capabilities : undefined;
});

/**
 * The Seerr URL the signed-in server advertises. Third in the precedence
 * (app-v1-spec §1.2): a plugin lock and the user's own value come first.
 */
export const capabilitySeerrUrlAtom = atom<string | undefined>(
  (get) => get(currentCapabilitiesAtom)?.seerrUrl,
);
