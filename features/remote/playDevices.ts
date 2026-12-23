import type {
  BaseItemDto,
  SessionInfoDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import { atom } from "jotai";
import { JELLYFIN_RECEIVER_CLIENT } from "@/constants/Cast";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";

/** Another device of this person's that can play a video now. */
export interface PlayDevice {
  sessionId: string;
  deviceId: string;
  name: string;
  /** Runs Adafin: before another app on the same device. */
  adafin: boolean;
}

/**
 * The devices a video can go to, from the server's sessions. An administrator's
 * list holds everyone's: only the person's own are offered. A Chromecast's
 * receiver is left to the Cast button's own list, which can also start it.
 */
export const playDevicesFrom = (
  sessions: readonly SessionInfoDto[],
  { userId, deviceId }: { userId?: string; deviceId?: string },
): PlayDevice[] =>
  sessions
    .filter(
      (session) =>
        session.Id &&
        session.DeviceId &&
        session.UserId === userId &&
        session.DeviceId !== deviceId &&
        session.SupportsRemoteControl === true &&
        session.Client !== JELLYFIN_RECEIVER_CLIENT &&
        session.PlayableMediaTypes?.some((type) => type === "Video"),
    )
    .map((session) => ({
      sessionId: session.Id as string,
      deviceId: session.DeviceId as string,
      name: session.DeviceName || session.Client || "",
      adafin: session.Client === ADAFIN_CLIENT_NAME,
    }))
    // Another player open on the same TV.
    .filter(
      ({ adafin, name }, _index, all) =>
        adafin || !all.some((other) => other.adafin && other.name === name),
    )
    .sort(
      (a, b) =>
        Number(b.adafin) - Number(a.adafin) || a.name.localeCompare(b.name),
    );

export const sameDevices = (
  a: readonly PlayDevice[],
  b: readonly PlayDevice[],
) =>
  a.length === b.length &&
  a.every(
    (device, index) =>
      device.sessionId === b[index].sessionId && device.name === b[index].name,
  );

export const playDevicesAtom = atom<PlayDevice[]>([]);

/** Picked with the Cast button: Play goes there until the phone is picked again. */
export const chosenDeviceIdAtom = atom<string | null>(null);

/** The chosen device while it can play. */
export const chosenDeviceAtom = atom(
  (get) =>
    get(playDevicesAtom).find(
      ({ deviceId }) => deviceId === get(chosenDeviceIdAtom),
    ) ?? null,
);

/** A video as this phone left it, for another device to go on with. */
export interface LeftVideo {
  item: BaseItemDto;
  positionTicks: number;
  mediaSourceId?: string;
  audioIndex?: number;
  subtitleIndex?: number;
}

/** The video closed here last, and when. */
export const leftVideoAtom = atom<(LeftVideo & { at: number }) | null>(null);

/** A video sent to a device that hasn't said yet that it plays, and since when. */
export const startingAtom = atom<{
  item: BaseItemDto;
  deviceName: string;
  positionTicks: number;
  at: number;
} | null>(null);

/** How long a device gets to start: a video on its way shows by then. */
export const START_MS = 30_000;

/** Set by the bar that offers it, so that a page leaves room. */
export const leftVideoShownAtom = atom(false);
