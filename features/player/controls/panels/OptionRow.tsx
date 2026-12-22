import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { PLAYER_CHROME } from "../constants";

interface OptionRowProps {
  label: string;
  onPress: () => void;
  /** For one of several: a check marks the chosen one. */
  selected?: boolean;
  /** For a switch: read out as on or off. */
  checked?: boolean;
  icon?: TideIconName;
  /** What is chosen behind this row, or its time. */
  value?: string;
  /** Opens another page. */
  chevron?: boolean;
  /** For a list that must know its rows' height: the label keeps to one line. */
  height?: number;
}

export const OptionRow: FC<OptionRowProps> = ({
  label,
  onPress,
  selected,
  checked,
  icon,
  value,
  chevron,
  height,
}) => {
  const isRadio = selected !== undefined;
  const isSwitch = checked !== undefined;
  return (
    <PressableScale
      onPress={onPress}
      highlight={tide.surface2}
      haptic='select'
      accessibilityRole={isRadio ? "radio" : isSwitch ? "switch" : "button"}
      accessibilityLabel={label}
      accessibilityValue={value ? { text: value } : undefined}
      accessibilityState={
        isRadio ? { checked: selected } : isSwitch ? { checked } : undefined
      }
      style={[styles.row, height !== undefined && { height }]}
    >
      {icon ? (
        <View style={styles.icon}>
          <TideIcon name={icon} size={20} color={tide.text2} />
        </View>
      ) : null}
      <TideText
        variant='bodySmall'
        color={selected || isSwitch || !isRadio ? "text" : "text2"}
        numberOfLines={height === undefined ? 2 : 1}
        style={[styles.label, selected && styles.selected]}
      >
        {label}
      </TideText>
      {value ? (
        <TideText variant='secondary' color='text2' tabular numberOfLines={1}>
          {value}
        </TideText>
      ) : null}
      {isRadio || isSwitch ? (
        <View style={styles.mark}>
          {selected || checked ? (
            <TideIcon name='check' size={18} color={tide.accentText} />
          ) : null}
        </View>
      ) : null}
      {chevron ? (
        <TideIcon name='chevronRight' size={14} color={tide.text3} />
      ) : null}
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: PLAYER_CHROME.TARGET,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  icon: { width: 24, alignItems: "center" },
  label: { flex: 1 },
  selected: { fontWeight: "600" },
  mark: { width: 20, alignItems: "center" },
});
