import { type FC, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";
import { TVSeekPreview, type TVSeekPreviewProps } from "./TVSeekPreview";

const TRACK = scaleSize(8);
const TRACK_ACTIVE = scaleSize(12);
const KNOB = scaleSize(28);

interface Props {
  progress: SharedValue<number>;
  max: SharedValue<number>;
  cacheProgress: SharedValue<number>;
  chapterPositions: number[];
  preview: Omit<TVSeekPreviewProps, "barWidth" | "progress" | "max">;
  /** Drawn as held: it has the focus, or the remote seeks with the controls away. */
  active: boolean;
  focusable: boolean;
  label: string;
  onPress: () => void;
  onFocus: () => void;
  onBlur: () => void;
  refSetter: (ref: ViewInstance | null) => void;
}

const share = (value: number, max: number) => {
  "worklet";
  return max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
};

/** The TV's position bar: left and right seek on it, OK plays and pauses. */
export const TVScrubber: FC<Props> = ({
  progress,
  max,
  cacheProgress,
  chapterPositions,
  preview,
  active,
  focusable,
  label,
  onPress,
  onFocus,
  onBlur,
  refSetter,
}) => {
  const [width, setWidth] = useState(0);
  const measure = (event: LayoutChangeEvent) =>
    setWidth(event.nativeEvent.layout.width);

  const cacheStyle = useAnimatedStyle(() => ({
    width: `${share(cacheProgress.value, max.value) * 100}%`,
  }));
  const fillStyle = useAnimatedStyle(() => ({
    width: `${share(progress.value, max.value) * 100}%`,
  }));
  const knobStyle = useAnimatedStyle(() => ({
    left: `${share(progress.value, max.value) * 100}%`,
  }));

  const height = active ? TRACK_ACTIVE : TRACK;
  return (
    <Pressable
      ref={refSetter}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      focusable={focusable}
      accessibilityRole='adjustable'
      accessibilityLabel={label}
      style={styles.target}
      onLayout={measure}
    >
      <View style={styles.preview} pointerEvents='none'>
        <TVSeekPreview
          {...preview}
          progress={progress}
          max={max}
          barWidth={width}
        />
      </View>
      <View style={[styles.track, { height, borderRadius: height / 2 }]}>
        <Animated.View style={[styles.cache, cacheStyle]} />
        <Animated.View style={[styles.fill, fillStyle]} />
        {chapterPositions.map((position) => (
          <View
            key={position}
            style={[styles.chapter, { left: `${position}%` }]}
          />
        ))}
      </View>
      {active ? <Animated.View style={[styles.knob, knobStyle]} /> : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  target: { flex: 1, height: scaleSize(48), justifyContent: "center" },
  preview: { position: "absolute", left: 0, right: 0, bottom: "100%" },
  track: { overflow: "hidden", backgroundColor: tide.trackOnImage },
  cache: {
    ...StyleSheet.absoluteFill,
    right: undefined,
    backgroundColor: tide.trackOnImage,
  },
  fill: {
    ...StyleSheet.absoluteFill,
    right: undefined,
    backgroundColor: tide.accent,
  },
  chapter: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: scaleSize(4),
    marginLeft: -scaleSize(2),
    backgroundColor: withAlpha(tide.reader, 0.7),
  },
  knob: {
    position: "absolute",
    top: (scaleSize(48) - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    marginLeft: -KNOB / 2,
    borderRadius: KNOB / 2,
    backgroundColor: tide.text,
  },
});
