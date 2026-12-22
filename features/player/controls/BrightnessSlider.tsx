import { type FC, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { ControlSlider } from "./ControlSlider";

// expo-brightness is not in TV builds.
const Brightness = !Platform.isTV ? require("expo-brightness") : null;

const BrightnessSlider: FC = () => {
  const { t } = useTranslation();
  const level = useSharedValue(0.5);
  const [supported, setSupported] = useState(Brightness !== null);

  useEffect(() => {
    if (!Brightness) return;
    let active = true;
    Brightness.getBrightnessAsync()
      .then((brightness: number) => {
        if (active) level.value = brightness;
      })
      .catch((error: unknown) => {
        console.warn("Brightness not supported on this device:", error);
        if (active) setSupported(false);
      });
    return () => {
      active = false;
    };
  }, [level]);

  const onChange = useCallback((brightness: number) => {
    Brightness?.setBrightnessAsync(brightness).catch((error: unknown) =>
      console.error("Error setting brightness:", error),
    );
  }, []);

  if (!supported) return null;

  return (
    <ControlSlider
      level={level}
      onChange={onChange}
      icon='brightness'
      accessibilityLabel={t("player.brightness")}
    />
  );
};

export default BrightnessSlider;
