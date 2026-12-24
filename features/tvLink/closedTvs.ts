import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { GeneralCommandType } from "@jellyfin/sdk/lib/generated-client/models";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { AppState } from "react-native";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import {
  type PlayDevice,
  playDevicesAtom,
} from "@/features/remote/playDevices";
import { type NetworkTv, TvLinkNative } from "@/modules/tv-link";
import { userAtom } from "@/utils/atoms/api";
import { sessionSupportsCommand } from "@/utils/jellyfin/playbackModes";
import { storage } from "@/utils/mmkv";

/** A TV that had Adafin open once, by its Jellyfin device id. */
export interface KnownTv {
  /** Whose session it was: another account on this phone has its own TVs. */
  userId: string;
  deviceId: string;
  name: string;
  /** Which TV on the network it is, once Adafin was opened there from here. */
  networkId?: string;
}

const STORAGE_KEY = "tvLink.knownTvs";

const readKnown = (): KnownTv[] => {
  try {
    const stored = JSON.parse(storage.getString(STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
};

const knownBaseAtom = atom<KnownTv[] | null>(null);
export const knownTvsAtom = atom(
  (get) => get(knownBaseAtom) ?? readKnown(),
  (_get, set, tvs: KnownTv[]) => {
    storage.set(STORAGE_KEY, JSON.stringify(tvs));
    set(knownBaseAtom, tvs);
  },
);

/** Those of whoever is signed in. */
export const myTvsAtom = atom((get) => {
  const userId = get(userAtom)?.Id;
  return get(knownTvsAtom).filter((tv) => tv.userId === userId);
});

/** Adafin on a TV, going by what it says it can do: it plays no music. */
const isTv = (session: SessionInfoDto) =>
  session.Client === ADAFIN_CLIENT_NAME &&
  session.SupportsRemoteControl === true &&
  !sessionSupportsCommand(session, GeneralCommandType.SetRepeatMode);

/** The known TVs with those among the person's own sessions; the same list when nothing is new. */
export const withSeenTvs = (
  known: KnownTv[],
  sessions: readonly SessionInfoDto[],
  userId: string | undefined,
): KnownTv[] => {
  let next = known;
  for (const session of sessions) {
    const { DeviceId: deviceId, DeviceName: name } = session;
    if (!userId || !deviceId || !name) continue;
    if (session.UserId !== userId || !isTv(session)) continue;
    const old = next.find(
      (tv) => tv.deviceId === deviceId && tv.userId === userId,
    );
    if (old?.name === name) continue;
    next = [
      ...next.filter((tv) => tv !== old),
      { ...old, userId, deviceId, name } satisfies KnownTv,
    ];
  }
  return next;
};

/** Remembers which TV on the network a device turned out to be. */
export const withNetworkId = (
  known: KnownTv[],
  deviceId: string,
  networkId: string,
): KnownTv[] =>
  known.map((tv) => {
    if (tv.deviceId === deviceId) return { ...tv, networkId };
    return tv.networkId === networkId ? { ...tv, networkId: undefined } : tv;
  });

export const networkTvsAtom = atom<NetworkTv[]>([]);

/** The network numbers TVs of the same name: "SHIELD (2)". */
export const plainName = (name: string) => name.replace(/ \(\d+\)$/, "");

/**
 * TVs that Adafin can be opened on: those that had it open once and don't now.
 * Which one on the network that is goes by the name until it was opened from
 * here. With several of one name all are offered, and with none of that name
 * every TV is: one of them is it.
 */
export const closedTvsFrom = (
  known: readonly KnownTv[],
  network: readonly NetworkTv[],
  open: readonly PlayDevice[],
): NetworkTv[] => {
  const closed = known.filter(
    ({ deviceId }) => !open.some((device) => device.deviceId === deviceId),
  );
  const taken = new Set(known.map(({ networkId }) => networkId));
  // An open TV that wasn't opened from here still takes its name off the list.
  const openNames = new Set(
    known
      .filter((tv) => !closed.includes(tv) && !tv.networkId)
      .map(({ name }) => name),
  );
  const free = network.filter(({ id }) => !taken.has(id));
  const offered = closed.flatMap(({ name, networkId }) => {
    if (networkId) return network.filter(({ id }) => id === networkId);
    const named = free.filter((tv) => plainName(tv.name) === name);
    if (named.length) return named;
    return free.filter((tv) => !openNames.has(plainName(tv.name)));
  });
  return network.filter((tv) => offered.includes(tv));
};

export const closedTvsAtom = atom((get) =>
  closedTvsFrom(get(myTvsAtom), get(networkTvsAtom), get(playDevicesAtom)),
);

/** Keeps `networkTvsAtom` up to date while the app is in front, for whoever has Adafin on a TV. */
export const useWatchNetworkTvs = () => {
  const setTvs = useSetAtom(networkTvsAtom);
  const wanted = useAtomValue(myTvsAtom).length > 0;
  useEffect(() => {
    const native = TvLinkNative;
    if (!native || !wanted) return;
    const found = native.addListener("onTvs", ({ tvs }) => setTvs(tvs));
    if (AppState.currentState === "active") native.startBrowsing();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") native.startBrowsing();
      else if (state === "background") native.stopBrowsing();
    });
    return () => {
      found.remove();
      appState.remove();
      native.stopBrowsing();
    };
  }, [setTvs, wanted]);
};
