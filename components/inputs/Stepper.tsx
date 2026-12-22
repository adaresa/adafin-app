import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { radii, sizes } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE, tabularNums } from "@/design/type";

interface StepperProps {
  value: number;
  disabled?: boolean;
  step: number;
  min: number;
  max: number;
  onUpdate: (value: number) => void;
  appendValue?: string;
  formatValue?: (value: number) => string;
}

export const Stepper: React.FC<StepperProps> = ({
  value,
  disabled = false,
  step,
  min,
  max,
  onUpdate,
  appendValue = "",
  formatValue,
}) => {
  const { t } = useTranslation();
  const shown = `${formatValue ? formatValue(value) : value}${appendValue}`;

  const button = (direction: "less" | "more") => {
    const less = direction === "less";
    const atEnd = less ? value <= min : value >= max;
    return (
      <PressableScale
        disabled={disabled || atEnd}
        onPress={() =>
          onUpdate(
            less ? Math.max(min, value - step) : Math.min(max, value + step),
          )
        }
        style={[styles.button, atEnd && !disabled && styles.atEnd]}
        accessibilityRole='button'
        accessibilityLabel={t(
          less ? "adafin.design.decrease" : "adafin.design.increase",
        )}
        accessibilityValue={{ text: shown }}
        accessibilityState={{ disabled: disabled || atEnd }}
      >
        <TideIcon name={less ? "minus" : "add"} size={16} />
      </PressableScale>
    );
  };

  return (
    <View style={styles.stepper}>
      {button("less")}
      <TideText
        variant='rowTitle'
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        style={styles.value}
      >
        {shown}
      </TideText>
      {button("more")}
    </View>
  );
};

const styles = StyleSheet.create({
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.capsule,
    backgroundColor: tide.surface2,
  },
  button: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  atEnd: { opacity: 0.35 },
  // Wide enough that the buttons stay put as digits come and go.
  value: { minWidth: 44, textAlign: "center", ...tabularNums },
});
