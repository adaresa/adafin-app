import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { FC } from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, type ViewProps } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { layout } from "@/design/space";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
import { PLAYER_CHROME } from "./constants";
import NextEpisodeCountDownButton from "./NextEpisodeCountDownButton";
import SkipButton from "./SkipButton";

interface Props {
  showSkipButton: boolean;
  skipButtonText?: string;
  showSkipCreditButton: boolean;
  skipCreditButtonText?: string;
  hasContentAfterCredits: boolean;
  willShowNextEpisode: boolean;
  showNextEpisode: boolean;
  autoAdvanceNextEpisode: boolean;
  remainingTime: number;
  isPlaying: boolean;
  itemId?: string | null;
  nextItem?: BaseItemDto | null;
  skipIntro: () => void;
  skipCredit: () => void;
  onNextEpisodeFinish: () => void;
  onNextEpisodePress: () => void;
  onNextEpisodeDecline: () => void;
  /** The height of the controls at the bottom, 0 while they are away. */
  controlsHeight: number;
  /** How much of the screen's foot a button here takes, 0 without one. */
  onCoverChange: (height: number) => void;
  importantForAccessibility: ViewProps["importantForAccessibility"];
}

/** Over the safe area while the controls are away. */
const HIDDEN_BOTTOM = 24;
/** Over the controls while they show. */
const CONTROLS_GAP = 4;
const ANIM_DURATION = 250;

// SkipButton hides at once (display:none); a lagged flag lets the fade play out.
const useDelayedHide = (value: boolean, duration: number): boolean => {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (value) {
      setDisplay(true);
      return;
    }
    const t = setTimeout(() => setDisplay(false), duration);
    return () => clearTimeout(t);
  }, [value, duration]);
  return value || display;
};

/** Skip and Next Episode buttons, shown without the controls. */
export const SkipSegmentOverlay: FC<Props> = ({
  showSkipButton,
  skipButtonText,
  showSkipCreditButton,
  skipCreditButtonText,
  hasContentAfterCredits,
  willShowNextEpisode,
  showNextEpisode,
  autoAdvanceNextEpisode,
  remainingTime,
  isPlaying,
  itemId,
  nextItem,
  skipIntro,
  skipCredit,
  onNextEpisodeFinish,
  onNextEpisodePress,
  onNextEpisodeDecline,
  controlsHeight,
  onCoverChange,
  importantForAccessibility,
}) => {
  const insets = useControlsSafeAreaInsets();
  const { t } = useTranslation();

  const showCredit =
    showSkipCreditButton && (hasContentAfterCredits || !willShowNextEpisode);
  const visible = showSkipButton || showCredit || showNextEpisode;

  const renderSkip = useDelayedHide(showSkipButton, ANIM_DURATION);
  const renderCredit = useDelayedHide(showCredit, ANIM_DURATION);

  const opacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, {
      duration: ANIM_DURATION,
      easing: Easing.out(Easing.quad),
    });
  }, [visible, opacity]);

  const place =
    controlsHeight > 0
      ? controlsHeight + CONTROLS_GAP
      : insets.bottom + HIDDEN_BOTTOM;
  const right = insets.right + layout.screenMargin;
  const bottom = useSharedValue(place);
  const overControls = controlsHeight > 0;

  // Out of the controls' way before they come, and down only once they are gone.
  useEffect(() => {
    bottom.value = overControls
      ? place
      : withDelay(
          PLAYER_CHROME.FADE_MS,
          withTiming(place, {
            duration: ANIM_DURATION,
            easing: Easing.out(Easing.quad),
          }),
        );
  }, [overControls, place, bottom]);

  const [height, setHeight] = useState(0);
  const covered = visible && height > 0 ? place + height : 0;
  useEffect(() => onCoverChange(covered), [covered, onCoverChange]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    bottom: bottom.value,
  }));

  return (
    <Animated.View
      style={[styles.container, { right }, animatedStyle]}
      pointerEvents={visible ? "box-none" : "none"}
      importantForAccessibility={importantForAccessibility}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      <SkipButton
        showButton={renderSkip}
        onPress={skipIntro}
        buttonText={skipButtonText ?? t("player.skip_intro")}
      />
      <SkipButton
        showButton={renderCredit}
        onPress={skipCredit}
        buttonText={skipCreditButtonText ?? t("player.skip_credits")}
      />
      {/* Here, so it can never overlap the skip buttons. */}
      <NextEpisodeCountDownButton
        show={showNextEpisode}
        autoAdvance={autoAdvanceNextEpisode}
        remainingMs={remainingTime}
        isPlaying={isPlaying}
        itemId={itemId}
        nextItem={nextItem}
        onFinish={onNextEpisodeFinish}
        onPress={onNextEpisodePress}
        onDecline={onNextEpisodeDecline}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    zIndex: 15,
  },
});
