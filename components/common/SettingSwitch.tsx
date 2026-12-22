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
  // Light when on too, not `onAccent`: a dark thumb reads as another control.
  thumbColor: tide.text,
  ios_backgroundColor: tide.switchOff,
} as const;

export const SettingSwitch: React.FC<SwitchProps> = (props) => {
  if (Platform.OS !== "android") return <Switch {...LOOK} {...props} />;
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
      <Switch {...LOOK} {...props} />
    </View>
  );
};
