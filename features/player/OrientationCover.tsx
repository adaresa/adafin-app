import { useAtom } from "jotai";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import {
  ORIENTATION_COVER_LIMIT_MS,
  ORIENTATION_COVER_SETTLE_MS,
} from "@/constants/Values";
import { duration } from "@/design/motion";
import { orientationCoverAtom } from "@/utils/atoms/orientationCover";

/** Black over the page while it turns upright under a closing video. */
export const OrientationCover = () => {
  const [covering, setCovering] = useAtom(orientationCoverAtom);
  const { width, height } = useWindowDimensions();
  const upright = height >= width;

  useEffect(() => {
    if (!covering) return;
    const timer = setTimeout(
      () => setCovering(false),
      upright ? ORIENTATION_COVER_SETTLE_MS : ORIENTATION_COVER_LIMIT_MS,
    );
    return () => clearTimeout(timer);
  }, [covering, upright, setCovering]);

  if (!covering) return null;
  return (
    <Animated.View
      testID='orientation-cover'
      exiting={FadeOut.duration(duration.fast)}
      style={styles.cover}
    />
  );
};

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, backgroundColor: "#000" },
});
