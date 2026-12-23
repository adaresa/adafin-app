import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { useCastDevice } from "@/modules/mpv-player/src/cast";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { chosenDeviceAtom } from "./playDevices";

/** "Plays on SHIELD" when Play doesn't play here, so that nobody starts a TV by surprise. */
export const usePlaysOn = (): string | undefined => {
  const { t } = useTranslation();
  const offline = useOfflineMode();
  const { enabled: inGroup } = useSyncPlay();
  const chosen = useAtomValue(chosenDeviceAtom);
  const receiver = useCastDevice();
  const device =
    chosen?.name ?? (receiver?.videoOut ? receiver.friendlyName : undefined);
  return device && !offline && !inGroup
    ? t("play_on.plays_on", { device })
    : undefined;
};
