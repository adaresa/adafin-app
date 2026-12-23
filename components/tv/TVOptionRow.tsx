import React from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { TV_SNAP_LINE } from "@/constants/TVScroll";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

/** Every row is this tall, so a long list can start at the chosen one. */
export const TV_OPTION_ROW_HEIGHT = scaleSize(92);

export interface TVOptionRowProps {
  label: string;
  sublabel?: string;
  icon?: TideIconName;
  /** What is chosen now, at the end of the row. */
  detail?: string;
  selected: boolean;
  /** Leads to another page of the panel. */
  leads?: boolean;
  /** Says where it stands; the remote passes over it. */
  disabled?: boolean;
  /** Does nothing for now, but keeps the focus. */
  waiting?: boolean;
  hasTVPreferredFocus?: boolean;
  onPress: () => void;
}

/** One line of a TVSidePanel. */
export const TVOptionRow = React.forwardRef<ViewInstance, TVOptionRowProps>(
  (
    {
      label,
      sublabel,
      icon,
      detail,
      selected,
      leads = false,
      disabled = false,
      waiting = false,
      hasTVPreferredFocus = false,
      onPress,
    },
    ref,
  ) => {
    const { focused, handleFocus, handleBlur } = useTVFocusAnimation();
    const color = focused ? "bg" : "text";
    return (
      <Pressable
        {...TV_SNAP_LINE}
        ref={ref}
        onPress={() => {
          if (!waiting) onPress();
        }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        disabled={disabled}
        focusable={!disabled}
        hasTVPreferredFocus={hasTVPreferredFocus && !disabled}
        accessibilityRole='button'
        accessibilityState={{ selected, disabled }}
        accessibilityLabel={[label, sublabel, detail]
          .filter(Boolean)
          .join(", ")}
        style={[
          styles.row,
          focused && styles.focused,
          (disabled || waiting) && styles.off,
        ]}
      >
        {icon ? (
          <TideIcon name={icon} size={scaleSize(36)} color={tide[color]} />
        ) : null}
        <View style={styles.text}>
          <TVText
            variant={selected || focused ? "label" : "body"}
            color={color}
            numberOfLines={1}
          >
            {label}
          </TVText>
          {sublabel ? (
            <TVText
              variant='caption'
              numberOfLines={1}
              style={{
                color: focused ? withAlpha(tide.bg, 0.7) : tide.text2,
              }}
            >
              {sublabel}
            </TVText>
          ) : null}
        </View>
        {detail ? (
          <TVText
            numberOfLines={1}
            style={[
              styles.detail,
              { color: focused ? withAlpha(tide.bg, 0.7) : tide.text2 },
            ]}
          >
            {detail}
          </TVText>
        ) : null}
        {selected ? (
          <TideIcon name='check' size={scaleSize(36)} color={tide[color]} />
        ) : null}
        {leads ? (
          <TideIcon
            name='chevronRight'
            size={scaleSize(32)}
            color={focused ? tide.bg : tide.text2}
          />
        ) : null}
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  row: {
    height: TV_OPTION_ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(20),
    marginHorizontal: scaleSize(32),
    paddingHorizontal: scaleSize(24),
    borderRadius: scaleSize(18),
  },
  focused: { backgroundColor: tide.text },
  off: { opacity: 0.55 },
  text: { flex: 1, minWidth: 0 },
  detail: { maxWidth: "45%" },
});
