import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MINI_PLAYER_ARTWORK_SIZE } from "@/constants/Music";
import { tide } from "@/design/colors";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration, easing, PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { MINI_BAR_PADDING, MiniBar } from "@/features/shell/MiniBar";
import {
  musicBarShownAtom,
  remoteBarShownAtom,
} from "@/features/shell/miniBars";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { MusicArtwork } from "./MusicArtwork";
import { musicCover } from "./musicCover";
import { artistLine } from "./trackList";

const VELOCITY_THRESHOLD = 1000;
const PULL_THRESHOLD = 16;
const IDLE_MS = 10_000;

// Logarithmic slowdown: never stops, just gets slower.
const rubberBand = (distance: number, scale: number = 6): number => {
  "worklet";
  const sign = distance < 0 ? -1 : 1;
  return sign * scale * Math.log(1 + Math.abs(distance) / scale);
};

/** The song that plays, over the tab bar: a tap or a pull up opens it, a pull down ends it. */
export function MiniPlayerBar() {
  const { currentTrack, isPlaying, isLoading } = useMusicPlayer();
  const overRemote = useAtomValue(remoteBarShownAtom);
  const idle = useIdle(!isPlaying && !isLoading);
  // Two bars are a lot of the screen: paused music waits until the TV is done.
  const shown = Boolean(currentTrack) && !(overRemote && idle);
  const setShown = useSetAtom(musicBarShownAtom);
  useEffect(() => {
    setShown(shown);
    return () => setShown(false);
  }, [shown, setShown]);
  return shown ? <Bar /> : null;
}

/** Paused for a while, not just now: the button to go on stays a moment. */
const useIdle = (paused: boolean) => {
  const [idle, setIdle] = useState(paused);
  useEffect(() => {
    if (!paused) {
      setIdle(false);
      return;
    }
    const timer = setTimeout(() => setIdle(true), IDLE_MS);
    return () => clearTimeout(timer);
  }, [paused]);
  return idle;
};

function Bar() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const router = useRouter();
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
    () => musicCover(api, currentTrack, MINI_PLAYER_ARTWORK_SIZE),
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
    <MiniBar
      gesture={pan}
      fraction={length > 0 ? progress / length : 0}
      moveStyle={pulled}
      pressStyle={press.style}
    >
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
          size={MINI_PLAYER_ARTWORK_SIZE}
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
        accessibilityLabel={isPlaying ? t("music.pause") : t("music.play")}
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
        <TideIcon name='nextItem' size={20} />
      </PressableScale>
    </MiniBar>
  );
}

const styles = StyleSheet.create({
  song: {
    flex: 1,
    height: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingLeft: MINI_BAR_PADDING,
  },
  text: { flex: 1, minWidth: 0, gap: 1 },
  control: {
    width: 46,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
