import type React from "react";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import {
  addSystemVolumeListener,
  getSystemVolumeAsync,
  hideSystemVolumeIndicator,
  setSystemVolume,
} from "@/modules/system-volume";
import { ControlSlider } from "./ControlSlider";

interface AudioSliderProps {
  setVisibility: (show: boolean) => void;
}

const AudioSlider: React.FC<AudioSliderProps> = ({ setVisibility }) => {
  const isTv = Platform.isTV;

  const volume = useSharedValue<number>(50);
  const isUserInteracting = useRef(false);
  // Set once the system reported a volume: the first read, which can take
  // seconds on iOS, must not overwrite it.
  const volumeReported = useRef(false);

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isTv) return;
    let active = true;
    getSystemVolumeAsync().then((current) => {
      if (active && !volumeReported.current && !isUserInteracting.current) {
        volume.value = current * 100;
      }
    });

    // This slider is the volume indicator while it is on screen.
    const releaseIndicator = hideSystemVolumeIndicator();
    return () => {
      active = false;
      releaseIndicator();
    };
  }, [isTv, volume]);

  const handleValueChange = (value: number) => {
    isUserInteracting.current = true;
    volume.value = value;
    setSystemVolume(value / 100);

    setTimeout(() => {
      isUserInteracting.current = false;
    }, 100);
  };

  useEffect(() => {
    if (isTv) return;
    const subscription = addSystemVolumeListener(({ volume: systemVolume }) => {
      volumeReported.current = true;
      if (!isUserInteracting.current) {
        volume.value = systemVolume * 100;
      }

      setVisibility(true);

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      timeoutRef.current = setTimeout(() => {
        setVisibility(false);
      }, 1000);
    });

    return () => {
      subscription.remove();
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [isTv, volume, setVisibility]);

  if (isTv) return null;

  return (
    <ControlSlider
      progress={volume}
      onValueChange={handleValueChange}
      icon='volume-high'
    />
  );
};

export default AudioSlider;
