import { type FC, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSharedValue } from "react-native-reanimated";
import {
  addSystemVolumeListener,
  getSystemVolumeAsync,
  setSystemVolume,
} from "@/modules/system-volume";
import { ControlSlider } from "./ControlSlider";

/** The report of a change made here arrives late, and would pull the bar back. */
const OWN_CHANGE_MS = 100;

const AudioSlider: FC = () => {
  const { t } = useTranslation();
  const level = useSharedValue(0.5);
  const changedAt = useRef(0);
  // Set once the system reported a volume: the first read, which can take
  // seconds on iOS, must not overwrite it.
  const volumeReported = useRef(false);

  useEffect(() => {
    let active = true;
    getSystemVolumeAsync().then((current) => {
      if (active && !volumeReported.current && changedAt.current === 0) {
        level.value = current;
      }
    });
    const subscription = addSystemVolumeListener(({ volume }) => {
      volumeReported.current = true;
      if (Date.now() - changedAt.current > OWN_CHANGE_MS) level.value = volume;
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [level]);

  const onChange = useCallback((volume: number) => {
    changedAt.current = Date.now();
    setSystemVolume(volume);
  }, []);

  return (
    <ControlSlider
      level={level}
      onChange={onChange}
      icon='volume'
      accessibilityLabel={t("player.volume")}
    />
  );
};

export default AudioSlider;
