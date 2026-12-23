import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Slider } from "react-native-awesome-slider";
import type { SharedValue } from "react-native-reanimated";
import { tide } from "@/design/colors";
import { sizes } from "@/design/space";

const TRACK_HEIGHT = 5;
const THUMB_SIZE = 13;

export interface MusicSliderProps {
  value: SharedValue<number>;
  minimum: SharedValue<number>;
  maximum: SharedValue<number>;
  /** Where the finger is, while it is down. */
  onScrub?: (value: number) => void;
  /** Where it let go. */
  onChange: (value: number) => void;
  /** The part behind it. */
  color?: string;
  accessibilityLabel: string;
  /** What a screen reader says of where it stands. */
  accessibilityText?: string;
  /** A screen reader's swipe up or down. */
  onStep?: (direction: 1 | -1) => void;
}

/** Where a song or a video is: a thin line with a target a finger can hit. */
export function MusicSlider({
  value,
  minimum,
  maximum,
  onScrub,
  onChange,
  color = tide.text,
  accessibilityLabel,
  accessibilityText,
  onStep,
}: MusicSliderProps) {
  const scrubbing = useRef(false);
  return (
    <View
      style={styles.target}
      accessible
      accessibilityRole='adjustable'
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={
        accessibilityText ? { text: accessibilityText } : undefined
      }
      accessibilityActions={
        onStep ? [{ name: "increment" }, { name: "decrement" }] : undefined
      }
      onAccessibilityAction={(event) =>
        onStep?.(event.nativeEvent.actionName === "increment" ? 1 : -1)
      }
    >
      <Slider
        theme={{
          maximumTrackTintColor: tide.track,
          minimumTrackTintColor: color,
        }}
        progress={value}
        minimumValue={minimum}
        maximumValue={maximum}
        onSlidingStart={() => {
          scrubbing.current = true;
        }}
        onValueChange={(next) => {
          if (scrubbing.current) onScrub?.(next);
        }}
        onSlidingComplete={(next) => {
          scrubbing.current = false;
          onChange(next);
        }}
        renderBubble={() => null}
        renderThumb={() => <View style={styles.thumb} />}
        thumbWidth={THUMB_SIZE}
        thumbTouchSize={sizes.minTarget}
        sliderHeight={TRACK_HEIGHT}
        containerStyle={styles.track}
        style={styles.slider}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  target: { height: sizes.minTarget, justifyContent: "center" },
  slider: { flex: 0, height: sizes.minTarget },
  track: { borderRadius: TRACK_HEIGHT / 2 },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: tide.text,
  },
});
