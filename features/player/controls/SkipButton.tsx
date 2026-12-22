import type { FC } from "react";
import { StyleSheet } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { PLAYER_CHROME } from "./constants";

interface SkipButtonProps {
  onPress: () => void;
  showButton: boolean;
  buttonText: string;
}

const SkipButton: FC<SkipButtonProps> = ({
  onPress,
  showButton,
  buttonText,
}) =>
  showButton ? (
    <PressableScale
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={buttonText}
      style={styles.button}
    >
      <TideText
        variant='button'
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        style={styles.label}
      >
        {buttonText}
      </TideText>
      <TideIcon name='nextItem' size={18} color={tide.text} />
    </PressableScale>
  ) : null;

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: PLAYER_CHROME.TARGET,
    paddingLeft: 20,
    paddingRight: 16,
    borderRadius: radii.capsule,
    borderWidth: 1,
    borderColor: withAlpha(tide.text, 0.4),
    backgroundColor: withAlpha(tide.sheet, 0.85),
  },
  label: { fontSize: 15 },
});

export default SkipButton;
