import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { ControlSlider } from "./ControlSlider";

const Brightness = !Platform.isTV ? require("expo-brightness") : null;

const BrightnessSlider = () => {
  const isTv = Platform.isTV;

  const brightness = useSharedValue(50);
  const isUserInteracting = useRef(false);
  const lastKnownBrightness = useRef<number>(50);
  const brightnessSupportedRef = useRef(true);
  const [brightnessSupported, setBrightnessSupported] = useState(true);

  const updateBrightnessFromDevice = async () => {
    // The ref, not the state: the interval holds the first render's closure.
    if (
      isTv ||
      !Brightness ||
      isUserInteracting.current ||
      !brightnessSupportedRef.current
    )
      return;

    try {
      const currentBrightness = await Brightness.getBrightnessAsync();
      const brightnessPercent = Math.round(currentBrightness * 100);

      if (Math.abs(brightnessPercent - lastKnownBrightness.current) > 1) {
        brightness.value = brightnessPercent;
        lastKnownBrightness.current = brightnessPercent;
      }
    } catch (error) {
      console.warn("Brightness not supported on this device:", error);
      // The ref stops the interval, the state hides the slider.
      brightnessSupportedRef.current = false;
      setBrightnessSupported(false);
    }
  };

  useEffect(() => {
    if (isTv) return;

    updateBrightnessFromDevice();

    // Polled, so a brightness gesture shows on the slider.
    const interval = setInterval(updateBrightnessFromDevice, 200);

    return () => {
      clearInterval(interval);
    };
  }, [isTv]);

  const handleValueChange = async (value: number) => {
    isUserInteracting.current = true;
    brightness.value = value;
    lastKnownBrightness.current = value;

    try {
      await Brightness.setBrightnessAsync(value / 100);
    } catch (error) {
      console.error("Error setting brightness:", error);
    }

    setTimeout(() => {
      isUserInteracting.current = false;
    }, 100);
  };

  if (isTv || !brightnessSupported) return null;

  return (
    <ControlSlider
      progress={brightness}
      onValueChange={handleValueChange}
      icon='sunny'
    />
  );
};

export default BrightnessSlider;
