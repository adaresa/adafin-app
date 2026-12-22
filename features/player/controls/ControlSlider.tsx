import { type FC, useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, type SharedValue } from "react-native-reanimated";
import type { TideIconName } from "@/design/components/TideIcon";
import { LEVEL_BAR, LevelIndicator } from "./LevelIndicator";

/** One step of a screen reader's swipe. */
const STEP = 0.1;

/**
 * A level that is dragged on its own bar: it stands with the controls for a
 * viewer who turned the swipe for it off.
 */
export const ControlSlider: FC<{
  /** 0 to 1. */
  level: SharedValue<number>;
  onChange: (level: number) => void;
  icon: TideIconName;
  accessibilityLabel: string;
}> = ({ level, onChange, icon, accessibilityLabel }) => {
  const [percent, setPercent] = useState<number>();
  const gesture = useMemo(() => {
    const move = (y: number) => {
      "worklet";
      // From the bar's foot, whose top is the pill's padding below the touch.
      const at = 1 - (y - 14) / LEVEL_BAR.HEIGHT;
      level.value = Math.min(1, Math.max(0, at));
      runOnJS(onChange)(level.value);
    };
    const pan = Gesture.Pan()
      .minDistance(0)
      .onStart((event) => move(event.y))
      .onUpdate((event) => move(event.y));
    // A pan never starts for a finger that does not move.
    const tap = Gesture.Tap().onEnd((event, success) => {
      if (success) move(event.y);
    });
    return Gesture.Race(pan, tap);
  }, [level, onChange]);

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={
          percent === undefined ? undefined : { text: `${percent}%` }
        }
        accessibilityActions={[{ name: "decrement" }, { name: "increment" }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const by = nativeEvent.actionName === "increment" ? STEP : -STEP;
          const next = Math.min(1, Math.max(0, level.value + by));
          level.value = next;
          setPercent(Math.round(next * 100));
          onChange(next);
        }}
      >
        <LevelIndicator level={level} icon={icon} />
      </View>
    </GestureDetector>
  );
};
