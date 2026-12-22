import type React from "react";
import { Platform, Switch, type SwitchProps, View } from "react-native";
import { tide } from "@/design/colors";

// Android's Switch is ~40x56 and inflates rows, and `transform: scale` doesn't shrink its layout box,
// so it sits centered in a fixed, clipped box: the height caps the row, the width keeps the switch
// still between on and off. Keep BOX_W >= the scaled width.
const BOX_W = 48;
const BOX_H = 30;

const LOOK = {
  trackColor: { true: tide.accent, false: tide.switchOff },
  ios_backgroundColor: tide.switchOff,
} as const;

/** The accent can be bright, so what sits on it is `onAccent`, never white. */
const thumbColor = (on?: boolean) => (on ? tide.onAccent : tide.text);

export const SettingSwitch: React.FC<SwitchProps> = (props) => {
  const thumb = thumbColor(props.value);
  if (Platform.OS !== "android")
    return <Switch {...LOOK} thumbColor={thumb} {...props} />;
  return (
    <View
      style={{
        width: BOX_W,
        height: BOX_H,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Switch {...LOOK} thumbColor={thumb} {...props} />
    </View>
  );
};
