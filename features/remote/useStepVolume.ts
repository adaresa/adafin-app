import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { KEY_VOLUME_DOWN, KEY_VOLUME_UP } from "@/features/tvLink/protocol";
import { useTvKeys } from "@/features/tvLink/useTvKeys";
import type { Remote } from "./useRemote";

/**
 * One step of the TV's volume, or null where nothing can change it. The key of
 * the TV's own remote first: the TV treats it as it treats that remote. The app
 * there can only ask Android, which on some TVs changes nothing.
 */
export const useStepVolume = ({
  session,
  can,
  stepVolume,
}: Pick<Remote, "session" | "can" | "stepVolume">):
  | Remote["stepVolume"]
  | null => {
  const { t } = useTranslation();
  const pressKey = useTvKeys(session.DeviceId ?? undefined);
  if (!pressKey) return can.volume ? stepVolume : null;
  return async (direction) => {
    if (await pressKey(direction > 0 ? KEY_VOLUME_UP : KEY_VOLUME_DOWN))
      return true;
    if (can.volume) return stepVolume(direction);
    toast.error(t("remote.failed"));
    return false;
  };
};
