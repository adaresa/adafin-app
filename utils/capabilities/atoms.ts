// Imported by `utils/atoms/settings.ts`: never import settings, the providers or anything that does.
import { atom } from "jotai";
import { CAPABILITIES_STORAGE_KEY } from "@/constants/Capabilities";
import { apiAtom } from "@/utils/atoms/api";
import { storage } from "@/utils/mmkv";
import {
  type Capabilities,
  type CapabilitiesOutcome,
  serverKey,
} from "./parse";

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

export const capabilitiesCacheAtom = atom<CapabilitiesCache>(loadCache());

/** A transient failure keeps the last answer, so a server restart never hides a tab. */
export const applyCapabilitiesOutcome = (
  cache: CapabilitiesCache,
  serverUrl: string,
  outcome: CapabilitiesOutcome,
): CapabilitiesCache => {
  if (outcome.kind === "transient") return cache;
  return { ...cache, [serverKey(serverUrl)]: outcome };
};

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

export const capabilitiesOf = (
  cache: CapabilitiesCache,
  basePath: string | undefined,
): Capabilities | undefined => {
  if (!basePath) return undefined;
  const entry = cache[serverKey(basePath)];
  return entry?.kind === "document" ? entry.capabilities : undefined;
};

export const currentCapabilitiesAtom = atom<Capabilities | undefined>((get) =>
  capabilitiesOf(get(capabilitiesCacheAtom), get(apiAtom)?.basePath),
);

/** After a plugin lock and the user's own value in precedence. */
export const capabilitySeerrUrlAtom = atom<string | undefined>(
  (get) => get(currentCapabilitiesAtom)?.seerrUrl,
);
