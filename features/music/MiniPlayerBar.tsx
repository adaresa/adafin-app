import { Ionicons } from "@expo/vector-icons";
import { useAtom } from "jotai";
import React, { useCallback, useMemo } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/common/GlassSurface";
import { Text } from "@/components/common/Text";
import {
  PressableScale,
  usePressFeedback,
} from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { ArtworkImage } from "@/features/music/ArtworkImage";
import {
  FLOATING_BAR_BOTTOM_GAP,
  FLOATING_BAR_HEIGHT,
} from "@/features/shell/floatingTabBarLayout";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

const HORIZONTAL_MARGIN = Platform.OS === "android" ? 12 : 20;
const BOTTOM_TAB_HEIGHT = 52;
const BAR_HEIGHT = Platform.OS === "android" ? 58 : 50;

// Layout points, shared by the box and the image request sized from it.
const ARTWORK_SIZE = 32;

const VELOCITY_THRESHOLD = 1000;

// Logarithmic slowdown: never stops, just gets slower.
const rubberBand = (distance: number, scale: number = 8): number => {
  "worklet";
  const absDistance = Math.abs(distance);
  const sign = distance < 0 ? -1 : 1;
  return sign * scale * Math.log(1 + absDistance / scale);
};

export const MiniPlayerBar: React.FC = () => {
  const [api] = useAtom(apiAtom);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { currentTrack, isPlaying, isLoading, togglePlayPause, next, stop } =
    useMusicPlayer();

  const translateY = useSharedValue(0);

  const imageUrl = useMemo(
    () =>
      getItemImageUrl(api, currentTrack, "album", {
        width: ARTWORK_SIZE,
        height: ARTWORK_SIZE,
      }),
    [api, currentTrack],
  );

  const handlePress = useCallback(() => {
    router.push("/(auth)/now-playing");
  }, [router]);

  const handlePlayPause = useCallback(
    (e: any) => {
      e.stopPropagation();
      togglePlayPause();
    },
    [togglePlayPause],
  );

  const handleNext = useCallback(
    (e: any) => {
      e.stopPropagation();
      next();
    },
    [next],
  );

  const handleDismiss = useCallback(() => {
    stop();
  }, [stop]);

  const panGesture = Gesture.Pan()
    .activeOffsetY([-15, 15])
    .onUpdate((event) => {
      translateY.value = rubberBand(event.translationY, 6);
    })
    .onEnd((event) => {
      const velocity = event.velocityY;
      const currentPosition = translateY.value;

      if (currentPosition < -16 || velocity < -VELOCITY_THRESHOLD) {
        // Slow return animation - won't jank with navigation
        translateY.value = withTiming(0, {
          duration: 600,
          easing: Easing.out(Easing.cubic),
        });
        runOnJS(handlePress)();
        return;
      }
      if (currentPosition > 16 || velocity > VELOCITY_THRESHOLD) {
        // No need to reset - component will unmount
        runOnJS(handleDismiss)();
        return;
      }

      translateY.value = withTiming(0, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      });
    });

  const animatedContainerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const animatedBarStyle = useAnimatedStyle(() => ({
    height: interpolate(
      translateY.value,
      [-50, 0, 50],
      [BAR_HEIGHT + 12, BAR_HEIGHT, BAR_HEIGHT],
      Extrapolation.EXTEND,
    ),
    opacity: interpolate(
      translateY.value,
      [0, 30],
      [1, 0.6],
      Extrapolation.CLAMP,
    ),
  }));

  // The whole bar gives under a finger on it, as the tab bar's own items do.
  const press = usePressFeedback();

  if (!currentTrack) return null;

  const content = (
    <>
      <Pressable
        onPress={handlePress}
        onPressIn={press.pressIn}
        onPressOut={press.pressOut}
        style={styles.tappableArea}
      >
        <View style={styles.albumArt}>
          {imageUrl ? (
            <ArtworkImage
              source={{ uri: imageUrl }}
              style={styles.albumImage}
              contentFit='cover'
              cachePolicy='memory-disk'
            />
          ) : (
            <View style={styles.albumPlaceholder}>
              <Ionicons name='musical-note' size={20} color='#888' />
            </View>
          )}
        </View>

        <View style={styles.trackInfo}>
          <Text numberOfLines={1} style={styles.trackTitle}>
            {currentTrack.Name}
          </Text>
          <Text numberOfLines={1} style={styles.artistName}>
            {currentTrack.Artists?.join(", ") || currentTrack.AlbumArtist}
          </Text>
        </View>
      </Pressable>

      <View style={styles.controls}>
        {isLoading ? (
          <ActivityIndicator size='small' color='white' style={styles.loader} />
        ) : (
          <>
            <PressableScale
              onPress={handlePlayPause}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              scale={PRESS_SCALE_SMALL}
              style={styles.controlButton}
            >
              <StateTransition
                stateKey={isPlaying ? "pause" : "play"}
                popFrom={popFrom.glyph}
              >
                <Ionicons
                  name={isPlaying ? "pause" : "play"}
                  size={26}
                  color='white'
                />
              </StateTransition>
            </PressableScale>
            <PressableScale
              onPress={handleNext}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              scale={PRESS_SCALE_SMALL}
              style={styles.controlButton}
            >
              <Ionicons name='play-forward' size={22} color='white' />
            </PressableScale>
          </>
        )}
      </View>
    </>
  );

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        style={[
          styles.container,
          {
            bottom:
              Platform.OS === "android"
                ? insets.bottom +
                  FLOATING_BAR_BOTTOM_GAP +
                  FLOATING_BAR_HEIGHT +
                  8
                : BOTTOM_TAB_HEIGHT + insets.bottom + 4,
          },
          animatedContainerStyle,
        ]}
      >
        <Animated.View style={press.style}>
          <Animated.View style={[styles.touchable, animatedBarStyle]}>
            {Platform.OS === "ios" && !Platform.isTV ? (
              <GlassSurface style={styles.blurContainer}>
                <View
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    paddingRight: 10,
                    paddingLeft: 20,
                  }}
                >
                  {content}
                </View>
              </GlassSurface>
            ) : (
              <View style={styles.androidContainer}>{content}</View>
            )}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: HORIZONTAL_MARGIN,
    right: HORIZONTAL_MARGIN,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  touchable: {
    borderRadius: 50,
    overflow: "hidden",
  },
  blurContainer: {
    flex: 1,
  },
  androidContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "rgba(28, 28, 30, 0.97)",
    borderRadius: 14,
    borderWidth: 0.5,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  tappableArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  albumArt: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#333",
  },
  albumImage: {
    width: "100%",
    height: "100%",
  },
  albumPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2a2a2a",
  },
  trackInfo: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
    justifyContent: "center",
  },
  trackTitle: {
    color: "white",
    fontSize: 14,
    fontWeight: "600",
  },
  artistName: {
    color: "rgba(255, 255, 255, 0.6)",
    fontSize: 12,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
  },
  controlButton: {
    padding: 8,
  },
  loader: {
    marginHorizontal: 16,
  },
});
