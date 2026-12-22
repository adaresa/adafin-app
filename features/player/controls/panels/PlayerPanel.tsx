import { type FC, type ReactNode, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide, withAlpha } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { duration, easing, spring } from "@/design/motion";
import { hairline, layout } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { PLAYER_CHROME } from "../constants";
import { PlayerIconButton } from "../PlayerIconButton";

const RADIUS = 22;
/** Dragged this far, or flicked this fast, it closes. */
const CLOSE_DISTANCE = 90;
const CLOSE_VELOCITY = 900;

interface PlayerPanelProps {
  title: string;
  /** Beside the video in landscape, over its foot in portrait. */
  side: "right" | "bottom";
  /** Room for two columns. */
  roomy?: boolean;
  onClose: () => void;
  /** For a page opened from another one. */
  onBack?: () => void;
  children: ReactNode;
}

/**
 * The player's one kind of menu. Not a Modal: that would turn the landscape
 * player on iOS, and bring the system bars back on Android.
 */
export const PlayerPanel: FC<PlayerPanelProps> = ({
  title,
  side,
  roomy = false,
  onClose,
  onBack,
  children,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const open = useSharedValue(0);
  const drag = useSharedValue(0);
  const fromRight = side === "right";
  const travel = fromRight ? width : height;

  useEffect(() => {
    open.value = withTiming(1, {
      duration: duration.base,
      easing: easing.standard,
    });
  }, [open]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        (onBack ?? onClose)();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack, onClose]);

  const pan = useMemo(() => {
    const gesture = Gesture.Pan()
      .onUpdate((event) => {
        drag.value = Math.max(
          0,
          fromRight ? event.translationX : event.translationY,
        );
      })
      .onEnd((event) => {
        const velocity = fromRight ? event.velocityX : event.velocityY;
        if (drag.value > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY) {
          runOnJS(onClose)();
          return;
        }
        drag.value = withSpring(0, spring.settle);
      });
    return fromRight
      ? gesture.activeOffsetX([-10, 10])
      : gesture.activeOffsetY([-10, 10]);
  }, [drag, fromRight, onClose]);

  const panelStyle = useAnimatedStyle(() => {
    // A short slide with a fade: the panel arrives rather than travels.
    const offset =
      (reduceMotion ? 0 : (1 - open.value) * Math.min(48, travel)) + drag.value;
    return {
      opacity: open.value,
      transform: [fromRight ? { translateX: offset } : { translateY: offset }],
    };
  });
  const backdropStyle = useAnimatedStyle(() => ({ opacity: open.value }));

  return (
    <View style={styles.layer} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole='button'
          accessibilityLabel={t("common.close")}
        />
      </Animated.View>
      <Animated.View
        onAccessibilityEscape={onClose}
        style={[
          styles.panel,
          fromRight
            ? [
                styles.right,
                {
                  width: roomy
                    ? PLAYER_CHROME.PANEL_WIDE_WIDTH
                    : PLAYER_CHROME.PANEL_WIDTH,
                  paddingTop: insets.top,
                  paddingRight: insets.right,
                },
              ]
            : styles.bottom,
          panelStyle,
        ]}
      >
        <GestureDetector gesture={pan}>
          <View>
            {fromRight ? null : <View style={styles.grabber} />}
            <View style={styles.header}>
              {onBack ? (
                <PlayerIconButton
                  icon='chevronLeft'
                  size={18}
                  accessibilityLabel={t("player.go_back")}
                  onPress={onBack}
                />
              ) : null}
              <TideText
                variant='sectionTitle'
                accessibilityRole='header'
                numberOfLines={1}
                style={[styles.title, onBack && styles.titleAfterBack]}
              >
                {title}
              </TideText>
              <PlayerIconButton
                icon='close'
                size={18}
                accessibilityLabel={t("common.close")}
                onPress={onClose}
              />
            </View>
          </View>
        </GestureDetector>
        <View style={styles.content}>{children}</View>
      </Animated.View>
    </View>
  );
};

/** What a panel's list leaves free at its end. */
export const usePanelEndPadding = (): number =>
  Math.max(useSafeAreaInsets().bottom, 12) + 8;

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 30 },
  backdrop: { flex: 1, backgroundColor: withAlpha(tide.reader, 0.45) },
  panel: {
    position: "absolute",
    overflow: "hidden",
    backgroundColor: tide.sheet,
    borderColor: tide.line,
  },
  right: {
    top: 0,
    bottom: 0,
    right: 0,
    maxWidth: PLAYER_CHROME.PANEL_MAX_WIDTH,
    borderTopLeftRadius: RADIUS,
    borderBottomLeftRadius: RADIUS,
    borderLeftWidth: hairline.width,
  },
  bottom: {
    left: 0,
    right: 0,
    bottom: 0,
    height: PLAYER_CHROME.PANEL_HEIGHT,
    borderTopLeftRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    borderTopWidth: hairline.width,
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: 3,
    marginTop: 8,
    backgroundColor: tide.trackOnImage,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 8,
    paddingVertical: 6,
  },
  title: { flex: 1, marginLeft: layout.screenMargin },
  titleAfterBack: { marginLeft: 0 },
  content: { flex: 1 },
});
