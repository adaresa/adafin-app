import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TVFocusGuideView, type ViewInstance } from "react-native";
import Animated from "react-native-reanimated";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { SEGMENT_SKIP_KEY, type SegmentTypeName } from "@/utils/segments";
import { useAboveControlsStyle } from "./hooks/useAboveControlsStyle";
import { TVPill } from "./TVPill";

export interface TVSkipSegmentCardProps {
  show: boolean;
  onPress: () => void;
  type: SegmentTypeName;
  /** 0 while the controls are away. */
  controlsHeight: number;
  refSetter?: (ref: ViewInstance | null) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  hasTVPreferredFocus?: boolean;
  /** Where Down goes. */
  downDestination?: ViewInstance | null;
}

export const TVSkipSegmentCard: FC<TVSkipSegmentCardProps> = ({
  show,
  onPress,
  type,
  controlsHeight,
  refSetter,
  onFocus,
  onBlur,
  hasTVPreferredFocus = true,
  downDestination,
}) => {
  const { t } = useTranslation();
  const position = useAboveControlsStyle(controlsHeight);

  if (!show) return null;

  return (
    <Animated.View
      style={[styles.container, position]}
      pointerEvents='box-none'
    >
      <Animated.View style={styles.backing}>
        <TVPill
          icon='forward'
          label={t(SEGMENT_SKIP_KEY[type])}
          onPress={onPress}
          refSetter={refSetter}
          onFocus={onFocus}
          onBlur={onBlur}
          hasTVPreferredFocus={hasTVPreferredFocus}
        />
      </Animated.View>
      {downDestination ? (
        <TVFocusGuideView
          destinations={[downDestination]}
          style={styles.guide}
        />
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: { position: "absolute", right: scaleSize(96), zIndex: 100 },
  // Its resting fill is thin, and there is a video behind it.
  backing: {
    borderRadius: radii.capsule,
    backgroundColor: withAlpha(tide.reader, 0.55),
  },
  guide: { height: 1, width: "100%" },
});
