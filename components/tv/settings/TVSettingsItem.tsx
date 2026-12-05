import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Pressable, View, type ViewInstance } from "react-native";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "../hooks/useTVFocusAnimation";

export interface TVSettingsItemBaseProps {
  label: string;
  disabled?: boolean;
  /**
   * Locked by the Streamyfin plugin. Distinct from `disabled` because the row
   * has to say why: an admin-locked setting is dropped on write and overridden
   * on read, so without a visible reason it looks like a broken control.
   */
  disabledByAdmin?: boolean;
}

/** A focusable settings row: the label (and the admin lock) on the left, `children` on the right. */
export const TVSettingsItem = React.forwardRef<
  ViewInstance,
  TVSettingsItemBaseProps & { onPress: () => void; children: ReactNode }
>(({ label, onPress, disabled, disabledByAdmin, children }, ref) => {
  const { t } = useTranslation();
  const isDisabled = disabled || disabledByAdmin;
  const typography = useScaledTVTypography();
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ scaleAmount: 1.02 });

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      disabled={isDisabled}
      focusable={!isDisabled}
    >
      <Animated.View
        style={[
          animatedStyle,
          {
            backgroundColor: focused
              ? "rgba(255, 255, 255, 0.15)"
              : "rgba(255, 255, 255, 0.05)",
            borderRadius: scaleSize(12),
            paddingVertical: scaleSize(16),
            paddingHorizontal: scaleSize(24),
            marginBottom: scaleSize(8),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            opacity: isDisabled ? 0.4 : 1,
          },
        ]}
      >
        <View>
          <Text style={{ fontSize: typography.body, color: "#FFFFFF" }}>
            {label}
          </Text>
          {disabledByAdmin && (
            <Text
              style={{
                fontSize: typography.callout,
                color: "#EF4444",
                marginTop: scaleSize(2),
              }}
            >
              {t("home.settings.disabled_by_admin")}
            </Text>
          )}
        </View>
        {children}
      </Animated.View>
    </Pressable>
  );
});
