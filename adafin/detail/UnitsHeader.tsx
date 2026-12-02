import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";

export interface UnitsHeaderProps {
  /** "Season 2", "Chapters". */
  title: string;
  /** The title opens a picker (the season menu): drawn with a chevron. */
  onTitlePress?: () => void;
  titleAccessibilityLabel?: string;
  /** Wraps the title, for a menu whose trigger it is. */
  wrapTitle?: (title: ReactNode) => ReactNode;
  /** The right side: "8 episodes", the order toggle, a download control. */
  trailing?: ReactNode;
}

/**
 * The units section's header (design brief §4.4 slot 6; mockup A's "Season
 * 2 ▾ · 8 episodes" and "Chapters · Newest first"): New York 21 like every
 * section header, the title a picker when the title has several seasons.
 */
export function UnitsHeader({
  title,
  onTitlePress,
  titleAccessibilityLabel,
  wrapTitle,
  trailing,
}: UnitsHeaderProps) {
  const titleNode = onTitlePress ? (
    <Pressable
      onPress={onTitlePress}
      hitSlop={8}
      accessibilityRole='button'
      accessibilityLabel={titleAccessibilityLabel ?? title}
      style={({ pressed }) => [styles.titleRow, pressed && styles.pressed]}
    >
      <TideText variant='sectionTitle' numberOfLines={2} style={styles.title}>
        {title}
      </TideText>
      <TideIcon name='chevronDown' size={16} color={tide.text} />
    </Pressable>
  ) : (
    <TideText
      variant='sectionTitle'
      accessibilityRole='header'
      numberOfLines={2}
      style={styles.title}
    >
      {title}
    </TideText>
  );
  return (
    <View style={styles.header}>
      <View style={styles.titleBox}>
        {wrapTitle ? wrapTitle(titleNode) : titleNode}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingRight: layout.screenMargin - 10,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow - 4,
  },
  titleBox: { flexShrink: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { flexShrink: 1 },
  trailing: { flexDirection: "row", alignItems: "center", gap: 4 },
  pressed: { opacity: 0.6 },
});
