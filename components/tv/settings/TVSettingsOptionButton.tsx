import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View, type ViewInstance } from "react-native";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { scaleSize } from "@/utils/scaleSize";
import { TVSettingsItem, type TVSettingsItemBaseProps } from "./TVSettingsItem";

export interface TVSettingsOptionButtonProps extends TVSettingsItemBaseProps {
  value: string;
  onPress: () => void;
}

/**
 * A settings row that opens a choice. The ref reaches its pressable, so a
 * screen can hand the focus back to it with requestTVFocus.
 */
export const TVSettingsOptionButton = React.forwardRef<
  ViewInstance,
  TVSettingsOptionButtonProps
>(({ value, ...rowProps }, ref) => {
  const typography = useScaledTVTypography();

  return (
    <TVSettingsItem ref={ref} {...rowProps}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginRight: scaleSize(12),
          }}
        >
          {value}
        </Text>
        <Ionicons name='chevron-forward' size={scaleSize(20)} color='#6B7280' />
      </View>
    </TVSettingsItem>
  );
});
