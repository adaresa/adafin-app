import type { FC, ReactNode } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";

const CIRCLE = scaleSize(200);

export interface TVCircleButtonProps {
  label: string;
  /** Under the label, quieter. */
  detail?: string;
  icon?: TideIconName;
  /** Fills the circle in place of the icon. */
  children?: ReactNode;
  /** Rides on the circle's edge. */
  badge?: TideIconName;
  onPress: () => void;
  onLongPress?: () => void;
  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
}

/** Someone, or somewhere, to choose: a circle with a name under it. */
export const TVCircleButton: FC<TVCircleButtonProps> = ({
  label,
  detail,
  icon,
  children,
  badge,
  onPress,
  onLongPress,
  hasTVPreferredFocus = false,
  disabled = false,
}) => {
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus && !disabled}
      disabled={disabled}
      focusable={!disabled}
      accessibilityRole='button'
      accessibilityLabel={[label, detail].filter(Boolean).join(", ")}
      style={styles.button}
    >
      <Animated.View style={animatedStyle}>
        <View style={[styles.circle, focused && styles.focused]}>
          {children ??
            (icon ? (
              <TideIcon
                name={icon}
                size={scaleSize(72)}
                color={focused ? tide.text : tide.text2}
              />
            ) : null)}
        </View>
        {badge ? (
          <View style={styles.badge}>
            <TideIcon name={badge} size={scaleSize(26)} color={tide.bg} />
          </View>
        ) : null}
      </Animated.View>
      <View style={styles.words}>
        <TVText
          variant='label'
          color={focused ? "text" : "text2"}
          numberOfLines={2}
          style={styles.centred}
        >
          {label}
        </TVText>
        {detail ? (
          <TVText
            variant='caption'
            color='text3'
            numberOfLines={2}
            style={styles.centred}
          >
            {detail}
          </TVText>
        ) : null}
      </View>
    </Pressable>
  );
};

/** In the middle while they fit, scrolling once they don't. */
export const TVCircleRow: FC<{ children: ReactNode }> = ({ children }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    style={styles.list}
    contentContainerStyle={styles.row}
  >
    {children}
  </ScrollView>
);

const styles = StyleSheet.create({
  button: { width: scaleSize(260), alignItems: "center", gap: scaleSize(20) },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.capsule,
    borderWidth: scaleSize(5),
    borderColor: "transparent",
    backgroundColor: tide.surface2,
  },
  focused: { borderColor: tide.text },
  badge: {
    position: "absolute",
    right: scaleSize(6),
    bottom: scaleSize(6),
    width: scaleSize(48),
    height: scaleSize(48),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.capsule,
    backgroundColor: tide.text,
  },
  words: { alignItems: "center", gap: scaleSize(4) },
  centred: { textAlign: "center" },
  list: { overflow: "visible" },
  row: {
    flexGrow: 1,
    justifyContent: "center",
    gap: scaleSize(24),
    paddingHorizontal: scaleSize(96),
    paddingVertical: scaleSize(16),
  },
});
