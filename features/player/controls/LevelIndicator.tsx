import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { radii } from "@/design/space";

export const LEVEL_BAR = { WIDTH: 6, HEIGHT: 132 } as const;

/** A level from 0 to 1 as an upright bar over its icon, on the picture. */
export const LevelIndicator: FC<{
  level: SharedValue<number>;
  icon: TideIconName;
}> = ({ level, icon }) => {
  const fill = useAnimatedStyle(() => ({
    height: Math.min(1, Math.max(0, level.value)) * LEVEL_BAR.HEIGHT,
  }));
  return (
    <View style={styles.pill}>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fill]} />
      </View>
      <TideIcon name={icon} size={20} color={tide.text} />
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.reader, 0.55),
  },
  track: {
    width: LEVEL_BAR.WIDTH,
    height: LEVEL_BAR.HEIGHT,
    borderRadius: LEVEL_BAR.WIDTH / 2,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: tide.trackOnImage,
  },
  fill: { width: "100%", backgroundColor: tide.text },
});
