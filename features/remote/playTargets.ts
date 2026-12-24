import { plainName } from "@/features/tvLink/closedTvs";
import type { CastDevice } from "@/modules/mpv-player/src/cast";
import { type NetworkTv } from "@/modules/tv-link";
import type { PlayDevice } from "./playDevices";

/** Somewhere else a video can play: a device with the app open, a TV where it's closed, or a Chromecast. */
export type PlayTarget =
  | { kind: "open"; device: PlayDevice }
  | { kind: "closed"; tv: NetworkTv }
  | { kind: "cast"; receiver: CastDevice };

/** Every place a video can go. The app on a TV does more than its Chromecast: one entry for both. */
export const playTargetsFrom = (
  devices: readonly PlayDevice[],
  closedTvs: readonly NetworkTv[],
  receivers: readonly CastDevice[],
): PlayTarget[] => [
  ...devices.map((device) => ({ kind: "open" as const, device })),
  ...closedTvs.map((tv) => ({ kind: "closed" as const, tv })),
  ...receivers
    .filter(
      ({ friendlyName, videoOut }) =>
        videoOut &&
        !devices.some(({ name, adafin }) => adafin && name === friendlyName) &&
        !closedTvs.some(({ name }) => plainName(name) === friendlyName),
    )
    .map((receiver) => ({ kind: "cast" as const, receiver })),
];

/** The one to name in a menu: the only one with Adafin, or else the only one there is. */
export const obviousTarget = (
  targets: readonly PlayTarget[],
): PlayTarget | null => {
  const own = targets.filter(
    (target) =>
      target.kind === "closed" ||
      (target.kind === "open" && target.device.adafin),
  );
  if (own.length === 1) return own[0];
  return targets.length === 1 ? targets[0] : null;
};

export const targetName = (target: PlayTarget): string => {
  if (target.kind === "open") return target.device.name;
  if (target.kind === "closed") return plainName(target.tv.name);
  return target.receiver.friendlyName;
};
