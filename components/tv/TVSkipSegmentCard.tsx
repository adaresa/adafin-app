import { Ionicons } from "@expo/vector-icons";
import type { FC } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  Animated as RNAnimated,
  StyleSheet,
  TVFocusGuideView,
  type ViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { scaleSize } from "@/utils/scaleSize";
import { SEGMENT_SKIP_KEY, type SegmentTypeName } from "@/utils/segments";
import { useAboveControlsStyle } from "./hooks/useAboveControlsStyle";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";

export type TVSkipSegmentType =
  | "intro"
  | "credits"
  | "outro"
  | "recap"
  | "commercial"
  | "preview";

// `credits` is Jellyfin's `Outro`; both show the same name as the other players.
const SEGMENT_NAME_BY_CARD_TYPE: Record<TVSkipSegmentType, SegmentTypeName> = {
  intro: "Intro",
  credits: "Outro",
  outro: "Outro",
  recap: "Recap",
  commercial: "Commercial",
  preview: "Preview",
};

export interface TVSkipSegmentCardProps {
  show: boolean;
  onPress: () => void;
  type: TVSkipSegmentType;
  controlsVisible?: boolean;
  refSetter?: (ref: ViewInstance | null) => void;
  hasTVPreferredFocus?: boolean;
  playButtonRef?: ViewInstance | null;
}

export const TVSkipSegmentCard: FC<TVSkipSegmentCardProps> = ({
  show,
  onPress,
  type,
  controlsVisible = false,
  refSetter,
  hasTVPreferredFocus = true,
  playButtonRef: downDestination,
}) => {
  const typography = useScaledTVTypography();
  const { t } = useTranslation();
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({
      scaleAmount: 1.1,
      duration: 120,
    });

  const containerAnimatedStyle = useAboveControlsStyle(controlsVisible);

  const labelText = t(SEGMENT_SKIP_KEY[SEGMENT_NAME_BY_CARD_TYPE[type]]);

  if (!show) return null;

  return (
    <Animated.View
      style={[styles.container, containerAnimatedStyle]}
      pointerEvents='box-none'
    >
      <Pressable
        ref={refSetter}
        onPress={onPress}
        onFocus={handleFocus}
        onBlur={handleBlur}
        hasTVPreferredFocus={hasTVPreferredFocus}
      >
        <RNAnimated.View
          style={[
            styles.button,
            animatedStyle,
            {
              backgroundColor: focused
                ? "rgba(255,255,255,0.3)"
                : "rgba(255,255,255,0.1)",
              borderColor: focused
                ? "rgba(255,255,255,0.8)"
                : "rgba(255,255,255,0.2)",
            },
          ]}
        >
          <Ionicons name='play-forward' size={scaleSize(20)} color='#fff' />
          <Text style={[styles.label, { fontSize: typography.callout }]}>
            {labelText}
          </Text>
        </RNAnimated.View>
      </Pressable>
      {downDestination && (
        <TVFocusGuideView
          destinations={[downDestination]}
          style={styles.returnFocusGuide}
        />
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    right: scaleSize(80),
    zIndex: 100,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: scaleSize(10),
    paddingHorizontal: scaleSize(18),
    borderRadius: scaleSize(12),
    borderWidth: scaleSize(2),
    gap: scaleSize(8),
  },
  label: {
    color: "#fff",
    fontWeight: "600",
  },
  returnFocusGuide: {
    height: 1,
    width: "100%",
  },
});
