import { useSetAtom } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import {
  CastState,
  disconnectRemoteTarget,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { dropCastWait } from "./castWait";
import { readLocalPlayback } from "./localPlayback";
import { chosenDeviceIdAtom, type PlayDevice } from "./playDevices";
import { useMoveToDevice } from "./useSendToDevice";

/** Closes the sheet and has videos play on a device from now on. One that plays here moves along. */
export const useChooseDevice = () => {
  const { t } = useTranslation();
  const { hideModal } = useGlobalModal();
  const setChosen = useSetAtom(chosenDeviceIdAtom);
  const casting = useCastState() === CastState.CONNECTED;
  const move = useMoveToDevice();
  return useCallback(
    (device: PlayDevice) => {
      dropCastWait();
      hideModal();
      setChosen(device.deviceId);
      if (casting) void disconnectRemoteTarget();
      const playing = readLocalPlayback();
      if (playing) void move(device, playing);
      else toast.success(t("play_on.chosen", { device: device.name }));
    },
    [hideModal, setChosen, casting, move, t],
  );
};
