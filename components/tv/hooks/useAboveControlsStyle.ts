import { useEffect } from "react";
import {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scaleSize } from "@/utils/scaleSize";

// Shared by the skip and next-episode cards, which never show together.
// Scaled so 4K TVs don't float the card far above the controls; 220 sits just
// above the controls bar (metadata + seekbar + buttons, about 200px at 1080p).
const BOTTOM_WITH_CONTROLS = scaleSize(220);
const BOTTOM_WITHOUT_CONTROLS = scaleSize(120);

/** A player card's `bottom`, animated to clear the controls while they show. */
export const useAboveControlsStyle = (controlsVisible: boolean) => {
  const bottomPosition = useSharedValue(
    controlsVisible ? BOTTOM_WITH_CONTROLS : BOTTOM_WITHOUT_CONTROLS,
  );

  useEffect(() => {
    const target = controlsVisible
      ? BOTTOM_WITH_CONTROLS
      : BOTTOM_WITHOUT_CONTROLS;
    bottomPosition.value = withTiming(target, {
      duration: 300,
      easing: Easing.out(Easing.quad),
    });
  }, [controlsVisible, bottomPosition]);

  return useAnimatedStyle(() => ({
    bottom: bottomPosition.value,
  }));
};
