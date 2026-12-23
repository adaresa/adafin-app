import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { TV_SNAP_LINE } from "@/constants/TVScroll";
import { type TideColor, tide } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";
import { useRememberedFocus } from "../hooks/useRememberedFocus";
import { useTVFocusAnimation } from "../hooks/useTVFocusAnimation";
import { TVText } from "../TVText";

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

/** What a row is about, and that an admin locked it. */
export const TVSettingsLabel: React.FC<{
  label: string;
  disabledByAdmin?: boolean;
  color?: TideColor;
}> = ({ label, disabledByAdmin, color = "text" }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.label}>
      <TVText color={color} numberOfLines={2}>
        {label}
      </TVText>
      {disabledByAdmin ? (
        <TVText variant='caption' color='waiting' numberOfLines={1}>
          {t("home.settings.disabled_by_admin")}
        </TVText>
      ) : null}
    </View>
  );
};

/** A focusable settings row: the label (and the admin lock) on the left, `children` on the right. */
export const TVSettingsItem = React.forwardRef<
  ViewInstance,
  TVSettingsItemBaseProps & {
    onPress: () => void;
    children?: (focused: boolean) => ReactNode;
  }
>(({ label, onPress, disabled, disabledByAdmin, children }, ref) => {
  const isDisabled = disabled || disabledByAdmin;
  // A choice opens in a panel, which gives the focus back to the row.
  const { setView, reportFocus } = useRememberedFocus((view) => {
    if (typeof ref === "function") ref(view);
    else if (ref) ref.current = view;
  });
  const { focused, handleFocus, handleBlur } = useTVFocusAnimation({
    onFocus: reportFocus,
  });

  return (
    <Pressable
      {...TV_SNAP_LINE}
      ref={setView}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      disabled={isDisabled}
      focusable={!isDisabled}
      accessibilityRole='button'
      style={[
        tvSettingsRow.row,
        focused && styles.focused,
        isDisabled && tvSettingsRow.disabled,
      ]}
    >
      <TVSettingsLabel
        label={label}
        disabledByAdmin={disabledByAdmin}
        color={focused ? "bg" : "text"}
      />
      {children?.(focused)}
    </Pressable>
  );
});

/** Every kind of row is laid out the same. */
export const tvSettingsRow = StyleSheet.create({
  row: {
    minHeight: scaleSize(88),
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(24),
    paddingHorizontal: scaleSize(28),
    paddingVertical: scaleSize(14),
    borderRadius: scaleSize(18),
  },
  disabled: { opacity: 0.4 },
});

const styles = StyleSheet.create({
  focused: { backgroundColor: tide.text },
  label: { flex: 1, minWidth: 0 },
});
