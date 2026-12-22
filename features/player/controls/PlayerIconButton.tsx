import { StyleSheet } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { PLAYER_CHROME } from "./constants";

interface PlayerIconButtonProps {
  icon: TideIconName;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
}

/** A bare glyph over the picture, with a full-size target. */
export const PlayerIconButton = ({
  icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  disabled = false,
  size = 24,
}: PlayerIconButtonProps) => (
  <PressableScale
    onPress={onPress}
    disabled={disabled}
    scale={PRESS_SCALE_SMALL}
    accessibilityRole='button'
    accessibilityLabel={accessibilityLabel}
    accessibilityHint={accessibilityHint}
    accessibilityState={{ disabled }}
    style={[styles.target, disabled && styles.disabled]}
  >
    <TideIcon name={icon} size={size} color={tide.text} />
  </PressableScale>
);

const styles = StyleSheet.create({
  target: {
    width: PLAYER_CHROME.TARGET,
    height: PLAYER_CHROME.TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.35 },
});
