import { useAtomValue } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  FadeInDown,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MINI_PLAYER_GAP, MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { tide } from "@/design/colors";
import { GlassPanel } from "@/design/components/GlassPanel";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration, easing, PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { useReduceMotion } from "@/design/useReduceMotion";
import {
  FLOATING_BAR_BOTTOM_GAP,
  FLOATING_BAR_HEIGHT,
  FLOATING_BAR_MARGIN,
} from "@/features/shell/floatingTabBarLayout";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { MusicArtwork } from "./MusicArtwork";
import { artistLine } from "./trackList";

/** The tab bar's top over the window's bottom inset: iOS's own, and the one Android draws. */
const TAB_BAR_TOP =
  Platform.OS === "android"
    ? FLOATING_BAR_BOTTOM_GAP + FLOATING_BAR_HEIGHT
    : 50;
const ARTWORK_SIZE = 42;
const PADDING = 8;
/** Round the cover's own corner, an even step out. */
const RADIUS = radii.image + PADDING;

const VELOCITY_THRESHOLD = 1000;
const PULL_THRESHOLD = 16;

// Logarithmic slowdown: never stops, just gets slower.
const rubberBand = (distance: number, scale: number = 6): number => {
  "worklet";
  const sign = distance < 0 ? -1 : 1;
  return sign * scale * Math.log(1 + Math.abs(distance) / scale);
};

/** The song that plays, over the tab bar: a tap or a pull up opens it, a pull down ends it. */
export function MiniPlayerBar() {
  const { currentTrack } = useMusicPlayer();
  if (!currentTrack) return null;
  return <Bar />;
}

function Bar() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const {
    currentTrack,
    isPlaying,
    isLoading,
    progress,
    duration: length,
    togglePlayPause,
    next,
    stop,
  } = useMusicPlayer();

  const imageUrl = useMemo(
    () =>
      getItemImageUrl(api, currentTrack, "album", {
        width: ARTWORK_SIZE,
        height: ARTWORK_SIZE,
      }),
    [api, currentTrack],
  );

  const open = useCallback(() => {
    router.push("/(auth)/now-playing");
  }, [router]);

  const pull = useSharedValue(0);
  const settle = { duration: duration.base, easing: easing.standard };
  const pan = Gesture.Pan()
    .activeOffsetY([-15, 15])
    .onUpdate((event) => {
      pull.value = rubberBand(event.translationY);
    })
    .onEnd((event) => {
      if (
        pull.value < -PULL_THRESHOLD ||
        event.velocityY < -VELOCITY_THRESHOLD
      ) {
        runOnJS(open)();
      } else if (
        pull.value > PULL_THRESHOLD ||
        event.velocityY > VELOCITY_THRESHOLD
      ) {
        // The bar goes with the song: nothing to put back.
        runOnJS(stop)();
        return;
      }
      pull.value = withTiming(0, settle);
    });
  const pulled = useAnimatedStyle(() => ({
    transform: [{ translateY: pull.value }],
    opacity: interpolate(pull.value, [0, 30], [1, 0.5], Extrapolation.CLAMP),
  }));

  // The whole bar gives under a finger on it, as the tab bar's own items do.
  const press = usePressFeedback();
  const artist = artistLine(currentTrack);

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={reduceMotion ? undefined : FadeInDown.duration(duration.base)}
        style={[
          styles.place,
          { bottom: insets.bottom + TAB_BAR_TOP + MINI_PLAYER_GAP },
        ]}
      >
        <Animated.View style={pulled}>
          <Animated.View style={[styles.shadow, press.style]}>
            <GlassPanel radius={RADIUS} style={styles.panel}>
              <View style={styles.row}>
                <Pressable
                  onPress={open}
                  onPressIn={press.pressIn}
                  onPressOut={press.pressOut}
                  style={styles.song}
                  accessibilityRole='button'
                  accessibilityLabel={[currentTrack?.Name, artist]
                    .filter(Boolean)
                    .join(", ")}
                  accessibilityHint={t("music.open_player")}
                  accessibilityActions={[
                    { name: "stop", label: t("music.track_options.stop") },
                  ]}
                  onAccessibilityAction={stop}
                >
                  <MusicArtwork
                    size={ARTWORK_SIZE}
                    kind='track'
                    uri={imageUrl}
                  />
                  <View style={styles.text}>
                    <TideText
                      variant='cardTitle'
                      numberOfLines={1}
                      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
                    >
                      {currentTrack?.Name}
                    </TideText>
                    {artist ? (
                      <TideText
                        variant='caption'
                        color='text2'
                        numberOfLines={1}
                        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
                      >
                        {artist}
                      </TideText>
                    ) : null}
                  </View>
                </Pressable>
                <PressableScale
                  onPress={togglePlayPause}
                  disabled={isLoading}
                  scale={PRESS_SCALE_SMALL}
                  accessibilityRole='button'
                  accessibilityLabel={
                    isPlaying ? t("music.pause") : t("music.play")
                  }
                  accessibilityState={{ disabled: isLoading, busy: isLoading }}
                  style={styles.control}
                >
                  {isLoading ? (
                    <ActivityIndicator size='small' color={tide.text} />
                  ) : (
                    <StateTransition
                      stateKey={isPlaying ? "pause" : "play"}
                      popFrom={popFrom.glyph}
                    >
                      <TideIcon name={isPlaying ? "pause" : "play"} size={24} />
                    </StateTransition>
                  )}
                </PressableScale>
                <PressableScale
                  onPress={next}
                  disabled={isLoading}
                  scale={PRESS_SCALE_SMALL}
                  accessibilityRole='button'
                  accessibilityLabel={t("music.next")}
                  accessibilityState={{ disabled: isLoading }}
                  style={styles.control}
                >
                  <TideIcon name='skipNext' size={20} />
                </PressableScale>
              </View>
              <View style={styles.track} pointerEvents='none'>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${length > 0 ? Math.min(100, (progress / length) * 100) : 0}%`,
                    },
                  ]}
                />
              </View>
            </GlassPanel>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  place: {
    position: "absolute",
    left: FLOATING_BAR_MARGIN,
    right: FLOATING_BAR_MARGIN,
    // On a tablet it stays the size of something to tap.
    maxWidth: 560,
    marginHorizontal: "auto",
  },
  shadow: {
    borderRadius: RADIUS,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  panel: { height: MINI_PLAYER_HEIGHT },
  row: { flex: 1, flexDirection: "row", alignItems: "center", paddingRight: 4 },
  song: {
    flex: 1,
    height: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingLeft: PADDING,
  },
  text: { flex: 1, minWidth: 0, gap: 1 },
  control: {
    width: 46,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    position: "absolute",
    left: RADIUS,
    right: RADIUS,
    bottom: 0,
    height: 2,
    overflow: "hidden",
    borderRadius: 1,
    backgroundColor: tide.track,
  },
  fill: { height: "100%", backgroundColor: tide.accent },
});
