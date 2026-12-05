import type { FC } from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useControlsSafeAreaInsets } from "@/hooks/useControlsSafeAreaInsets";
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
  nextIsEpisode?: boolean;
  skipIntro: () => void;
  skipCredit: () => void;
  onNextEpisodeFinish: () => void;
  onNextEpisodePress: () => void;
  controlsVisible: boolean;
  hasChapters?: boolean;
}

// Over the safe-area insets. Visible: above the progress bar, below the volume
// slider, and left of the chapters icon only when it is drawn.
const HIDDEN_BOTTOM = 24;
const EDGE_RIGHT = 24;
const VISIBLE_BOTTOM = 65;
const CHAPTERS_RIGHT = 52;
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
  nextIsEpisode,
  skipIntro,
  skipCredit,
  onNextEpisodeFinish,
  onNextEpisodePress,
  controlsVisible,
  hasChapters,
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

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  // No slide animation: it would sweep through an overlap while controls toggle.
  const bottom =
    insets.bottom + (controlsVisible ? VISIBLE_BOTTOM : HIDDEN_BOTTOM);
  const right =
    insets.right +
    (controlsVisible && hasChapters ? CHAPTERS_RIGHT : EDGE_RIGHT);

  return (
    <Animated.View
      style={[styles.container, { right, bottom }, animatedStyle]}
      pointerEvents={visible ? "box-none" : "none"}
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
        nextIsEpisode={nextIsEpisode}
        onFinish={onNextEpisodeFinish}
        onPress={onNextEpisodePress}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    flexDirection: "row",
    gap: 8,
    zIndex: 15,
  },
});
