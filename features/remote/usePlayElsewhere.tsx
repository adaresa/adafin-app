import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useStore } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { closedTvsAtom } from "@/features/tvLink/closedTvs";
import { OpenTvSheet } from "@/features/tvLink/OpenTvSheet";
import {
  type CastDevice,
  castDevices,
  connectToCastDevice,
  currentCastSession,
  disconnectRemoteTarget,
  useCastDevice,
} from "@/modules/mpv-player/src/cast";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { PlayOnSheet } from "./PlayOnSheet";
import {
  chosenDeviceAtom,
  chosenDeviceIdAtom,
  type PlayDevice,
  playDevicesAtom,
  START_MS,
} from "./playDevices";
import {
  obviousTarget,
  type PlayTarget,
  playTargetsFrom,
  targetName,
} from "./playTargets";

/**
 * A menu's entry that plays a video on a TV: it names the TV when there is one
 * to mean, and else opens the list. Undefined with nowhere to play. Everything
 * is read when the menu opens, so its page doesn't draw again with each device.
 */
export const usePlayElsewhere = (
  /** Plays where the Cast button says. */
  play: (item: BaseItemDto) => void,
): ((item: BaseItemDto) => { label: string; run: () => void } | undefined) => {
  const { t } = useTranslation();
  const store = useStore();
  const { showModal, hideModal } = useGlobalModal();
  const { enabled: inGroup } = useSyncPlay();
  // Opening a TV takes a while, and by then the page has another one.
  const latestPlay = useRef(play);
  latestPlay.current = play;

  /** Waits for a Chromecast to connect: only then can `play` cast to it. */
  const waiting = useRef<{
    item: BaseItemDto;
    receiverId: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const stopWaiting = useCallback(() => {
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
  }, []);
  const connectedId = useCastDevice()?.deviceId;
  useEffect(() => {
    const next = waiting.current;
    if (!next || next.receiverId !== connectedId) return;
    stopWaiting();
    latestPlay.current(next.item);
  }, [connectedId, stopWaiting]);
  useEffect(() => stopWaiting, [stopWaiting]);

  const playOnDevice = useCallback(
    (item: BaseItemDto, device: PlayDevice) => {
      stopWaiting();
      store.set(chosenDeviceIdAtom, device.deviceId);
      // Gone since the menu opened: Play would start here instead.
      if (!store.get(chosenDeviceAtom)) {
        store.set(chosenDeviceIdAtom, null);
        toast.error(t("play_on.not_started", { device: device.name }));
        return;
      }
      if (currentCastSession()) void disconnectRemoteTarget();
      latestPlay.current(item);
    },
    [store, stopWaiting, t],
  );

  const cast = useCallback(
    async (item: BaseItemDto, { deviceId, friendlyName }: CastDevice) => {
      stopWaiting();
      store.set(chosenDeviceIdAtom, null);
      if (currentCastSession()?.device?.deviceId === deviceId) {
        latestPlay.current(item);
        return;
      }
      const failed = () => {
        stopWaiting();
        toast.error(t("play_on.not_started", { device: friendlyName }));
      };
      waiting.current = {
        item,
        receiverId: deviceId,
        timer: setTimeout(failed, START_MS),
      };
      const mine = waiting.current;
      const found = await connectToCastDevice(deviceId).catch(() => false);
      if (!found && waiting.current === mine) failed();
    },
    [store, stopWaiting, t],
  );

  return useCallback(
    (item) => {
      if (inGroup) return undefined;
      const targets = playTargetsFrom(
        store.get(playDevicesAtom),
        store.get(closedTvsAtom),
        castDevices(),
      );
      if (!targets.length) return undefined;
      const playOn = (target: PlayTarget) => {
        if (target.kind === "closed") {
          showModal(
            <OpenTvSheet
              tv={target.tv}
              onOpened={(device) => {
                hideModal();
                playOnDevice(item, device);
              }}
            />,
          );
          return;
        }
        hideModal();
        if (target.kind === "open") playOnDevice(item, target.device);
        else void cast(item, target.receiver);
      };
      const target = obviousTarget(targets, store.get(chosenDeviceIdAtom));
      return target
        ? {
            label: t("play_on.play_on", { device: targetName(target) }),
            run: () => playOn(target),
          }
        : {
            label: t("play_on.move"),
            run: () => showModal(<PlayOnSheet onPick={playOn} />),
          };
    },
    [inGroup, store, t, showModal, hideModal, playOnDevice, cast],
  );
};
