import React from "react";
import { StyleSheet, type ViewInstance } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "../TVText";
import { TVSettingsItem, type TVSettingsItemBaseProps } from "./TVSettingsItem";

export interface TVSettingsOptionButtonProps extends TVSettingsItemBaseProps {
  /** What is chosen now. */
  value?: string;
  onPress: () => void;
}

/**
 * A settings row that opens a choice. The ref reaches its pressable, so a
 * screen can hand the focus back to it with requestTVFocus.
 */
export const TVSettingsOptionButton = React.forwardRef<
  ViewInstance,
  TVSettingsOptionButtonProps
>(({ value, ...row }, ref) => (
  <TVSettingsItem ref={ref} {...row}>
    {(focused) => {
      const color = focused ? withAlpha(tide.bg, 0.7) : tide.text2;
      return (
        <>
          {value ? (
            <TVText numberOfLines={1} style={[styles.value, { color }]}>
              {value}
            </TVText>
          ) : null}
          <TideIcon name='chevronRight' size={scaleSize(32)} color={color} />
        </>
      );
    }}
  </TVSettingsItem>
));

const styles = StyleSheet.create({
  value: { maxWidth: "50%", marginRight: scaleSize(-12) },
});
