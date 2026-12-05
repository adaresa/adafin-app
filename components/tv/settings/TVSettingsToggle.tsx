import type React from "react";
import { View } from "react-native";
import { scaleSize } from "@/utils/scaleSize";
import { TVSettingsItem, type TVSettingsItemBaseProps } from "./TVSettingsItem";

export interface TVSettingsToggleProps extends TVSettingsItemBaseProps {
  value: boolean;
  onToggle: (value: boolean) => void;
}

export const TVSettingsToggle: React.FC<TVSettingsToggleProps> = ({
  value,
  onToggle,
  ...rowProps
}) => (
  <TVSettingsItem onPress={() => onToggle(!value)} {...rowProps}>
    <View
      style={{
        width: scaleSize(56),
        height: scaleSize(32),
        borderRadius: scaleSize(16),
        backgroundColor: value ? "#FFFFFF" : "#4B5563",
        justifyContent: "center",
        paddingHorizontal: scaleSize(2),
      }}
    >
      <View
        style={{
          width: scaleSize(28),
          height: scaleSize(28),
          borderRadius: scaleSize(14),
          backgroundColor: value ? "#000000" : "#FFFFFF",
          alignSelf: value ? "flex-end" : "flex-start",
        }}
      />
    </View>
  </TVSettingsItem>
);
