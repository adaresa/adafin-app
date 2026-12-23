import { type FC, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Image } from "@/components/common/ServerImage";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { duration } from "@/design/motion";
import { scaleSize } from "@/utils/scaleSize";

const WIDTH = scaleSize(420);
const DEFAULT_ASPECT = 16 / 9;

export interface TVSeekPreviewProps {
  /** A tile sheet, and which of its tiles shows the position. */
  trickPlayUrl: { x: number; y: number; url: string } | null;
  trickplayInfo: {
    aspectRatio?: number;
    data: { TileWidth?: number; TileHeight?: number };
  } | null;
  /** The position it is on, spelled out. */
  time: string;
  visible: boolean;
  progress: SharedValue<number>;
  max: SharedValue<number>;
  barWidth: number;
}

/** The room the frame takes over the scrubber; none without frames. */
export const seekFrameHeight = (
  trickplayInfo: TVSeekPreviewProps["trickplayInfo"],
): number =>
  trickplayInfo ? WIDTH / (trickplayInfo.aspectRatio || DEFAULT_ASPECT) : 0;

/** The frame and the time a seek is at, over the scrubber's knob. */
export const TVSeekPreview: FC<TVSeekPreviewProps> = ({
  trickPlayUrl,
  trickplayInfo,
  time,
  visible,
  progress,
  max,
  barWidth,
}) => {
  const opacity = useSharedValue(0);
  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, { duration: duration.fast });
  }, [visible, opacity]);

  const position = useAnimatedStyle(() => {
    const share = max.value > 0 ? progress.value / max.value : 0;
    const x = share * barWidth - WIDTH / 2;
    return {
      opacity: opacity.value,
      transform: [{ translateX: Math.max(0, Math.min(x, barWidth - WIDTH)) }],
    };
  });

  const height = seekFrameHeight(trickplayInfo);
  return (
    <Animated.View style={[styles.preview, position]}>
      {trickPlayUrl && trickplayInfo ? (
        <View style={[styles.frame, { height }]}>
          <Image
            source={{ uri: trickPlayUrl.url }}
            cachePolicy='memory-disk'
            contentFit='cover'
            style={{
              width: WIDTH * (trickplayInfo.data.TileWidth ?? 1),
              height: height * (trickplayInfo.data.TileHeight ?? 1),
              transform: [
                { translateX: -trickPlayUrl.x * WIDTH },
                { translateY: -trickPlayUrl.y * height },
              ],
            }}
          />
        </View>
      ) : null}
      <TVText variant='label' tabular>
        {time}
      </TVText>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  preview: {
    width: WIDTH,
    alignItems: "center",
    gap: scaleSize(12),
    paddingBottom: scaleSize(8),
  },
  frame: {
    width: WIDTH,
    overflow: "hidden",
    borderRadius: scaleSize(16),
    borderWidth: scaleSize(3),
    borderColor: tide.text,
    backgroundColor: tide.surface,
  },
});
