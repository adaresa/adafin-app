import { useEffect } from "react";
import {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scaleSize } from "@/utils/scaleSize";

const GAP = scaleSize(24);
const RESTING = scaleSize(96);

/** A player card's `bottom`: over the controls while they show, which are `controlsHeight` tall. */
export const useAboveControlsStyle = (controlsHeight: number) => {
  const target = controlsHeight > 0 ? controlsHeight + GAP : RESTING;
  const bottom = useSharedValue(target);

  useEffect(() => {
    bottom.value = withTiming(target, {
      duration: 300,
      easing: Easing.out(Easing.quad),
    });
  }, [target, bottom]);

  return useAnimatedStyle(() => ({ bottom: bottom.value }));
};
