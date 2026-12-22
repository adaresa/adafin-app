import type React from "react";
import { Platform, Switch, type SwitchProps, View } from "react-native";

// Android's Switch is ~40x56 and inflates rows, and `transform: scale` doesn't shrink its layout box,
// so it sits centered in a fixed, clipped box: the height caps the row, the width keeps the switch
// still between on and off. Keep BOX_W >= the scaled width. iOS renders it untouched.
const BOX_W = 40;
const BOX_H = 30;
const SCALE = 0.9;

export const SettingSwitch: React.FC<SwitchProps> = (props) => {
  if (Platform.OS !== "android") return <Switch {...props} />;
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
      <Switch
        {...props}
        style={[props.style, { transform: [{ scale: SCALE }] }]}
      />
    </View>
  );
};
