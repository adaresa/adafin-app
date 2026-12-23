import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { TVKey } from "@/components/tv/TVKey";
import { TVSheetTiming } from "@/constants/TVSheet";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";

const SIZE = 104;
const ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

interface TVPinPadProps {
  onDigitPress: (digit: string) => void;
  onBackspace: () => void;
  /** The keys take no press, and keep the focus. */
  disabled?: boolean;
  backspaceDisabled?: boolean;
}

/** Digits for the remote; the focus starts on the 1. */
export const TVPinPad: React.FC<TVPinPadProps> = ({
  onDigitPress,
  onBackspace,
  disabled = false,
  backspaceDisabled = false,
}) => {
  const { t } = useTranslation();
  const first = useRef<ViewInstance | null>(null);
  const setFirst = useCallback((view: ViewInstance | null) => {
    first.current = view;
  }, []);

  useEffect(() => {
    const timer = setTimeout(
      () => requestTVFocus(first.current),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, []);

  const digit = (value: string) => (
    <TVKey
      key={value}
      label={value}
      size={SIZE}
      waiting={disabled}
      refSetter={value === "1" ? setFirst : undefined}
      hasTVPreferredFocus={value === "1"}
      onPress={() => onDigitPress(value)}
    />
  );

  return (
    <View style={styles.pad}>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map(digit)}
        </View>
      ))}
      <View style={styles.row}>
        <View style={styles.gap} />
        {digit("0")}
        <TVKey
          icon='backspace'
          label={t("common.delete")}
          size={SIZE}
          waiting={disabled || backspaceDisabled}
          onPress={onBackspace}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  pad: { gap: scaleSize(20) },
  row: { flexDirection: "row", gap: scaleSize(20) },
  gap: { width: scaleSize(SIZE) },
});
