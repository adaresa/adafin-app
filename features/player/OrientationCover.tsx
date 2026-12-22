import { useAtom } from "jotai";
import { useCallback, useEffect } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import {
  ORIENTATION_COVER_LIMIT_MS,
  ORIENTATION_COVER_SETTLE_MS,
} from "@/constants/Values";
import { duration } from "@/design/motion";
import { orientationCoverAtom } from "@/utils/atoms/orientationCover";

// Reduce Motion skips a delay along with the movement, and the wait is the point.
const FADE = { duration: duration.fast, reduceMotion: ReduceMotion.Never };

const Cover = ({ onLifted }: { onLifted: () => void }) => {
  const { width, height } = useWindowDimensions();
  const upright = height >= width;
  const opacity = useSharedValue(1);

  // Timed on the UI thread: laying the page out again can hold JavaScript up
  // for longer than the limit.
  useEffect(() => {
    opacity.set(
      withDelay(
        upright ? ORIENTATION_COVER_SETTLE_MS : ORIENTATION_COVER_LIMIT_MS,
        withTiming(0, FADE, (finished) => {
          if (finished) runOnJS(onLifted)();
        }),
        ReduceMotion.Never,
      ),
    );
  }, [upright, opacity, onLifted]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View testID='orientation-cover' style={[styles.cover, style]} />
  );
};

/** Black over the page while it turns upright under a closing video. */
export const OrientationCover = () => {
  const [covering, setCovering] = useAtom(orientationCoverAtom);
  const lift = useCallback(() => setCovering(false), [setCovering]);
  return covering ? <Cover onLifted={lift} /> : null;
};

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: "#000" },
});
