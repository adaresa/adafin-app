import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVPinPad } from "@/components/inputs/TVPinPad";
import { tide } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";

export const PIN_LENGTH = 4;

interface TVPinInputProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Colours the dots: that was not the PIN. */
  wrong?: boolean;
  /** The pad takes no press for now. */
  disabled?: boolean;
}

/** A PIN typed with the remote: a dot for each digit, and the keys under them. */
export const TVPinInput: React.FC<TVPinInputProps> = ({
  value,
  onChangeText,
  wrong = false,
  disabled = false,
}) => {
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={t("pin.digits_entered", {
          count: value.length,
          total: PIN_LENGTH,
        })}
        accessibilityLiveRegion='polite'
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <View
            key={index}
            style={[
              styles.dot,
              value.length > index && styles.filled,
              wrong && styles.wrong,
            ]}
          />
        ))}
      </View>
      <TVPinPad
        onDigitPress={(digit) => {
          if (value.length < PIN_LENGTH) onChangeText(`${value}${digit}`);
        }}
        onBackspace={() => onChangeText(value.slice(0, -1))}
        disabled={disabled}
        backspaceDisabled={value.length === 0}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { alignItems: "center", gap: scaleSize(48) },
  dots: { flexDirection: "row", gap: scaleSize(28) },
  dot: {
    width: scaleSize(28),
    height: scaleSize(28),
    borderRadius: radii.capsule,
    borderWidth: scaleSize(3),
    borderColor: tide.text3,
  },
  filled: { backgroundColor: tide.text, borderColor: tide.text },
  wrong: { backgroundColor: tide.danger, borderColor: tide.danger },
});
