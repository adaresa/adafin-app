import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { layout } from "../space";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";

export interface SectionHeaderProps {
  title: string;
  /** A count after the title: "Shows 48". */
  count?: string;
  /** One line under the title: why a row is there. */
  caption?: string;
  /** "See all", or a chevron alone when `compact`. */
  onSeeAll?: () => void;
  /**
   * The action as a chevron alone, and the whole header pressable (Watch's
   * shelves), instead of "See all ›".
   */
  compact?: boolean;
  /** A custom action label instead of "See all" ("Last read ▾"). */
  actionLabel?: string;
  /**
   * The action's glyph: a chevron right for "See all", down for a custom
   * label (a menu); null for a plain command ("Pause all").
   */
  actionIcon?: "chevronRight" | "chevronDown" | null;
  /** A command rather than navigation: accent text ("Pause all"). */
  actionAccent?: boolean;
  /** The first header under a large title sits closer. */
  first?: boolean;
}

/**
 * A section's header (design brief §5.3; mockup `.sh`): New York 21 with an
 * optional count, caption and "See all". 26 pt above, 12 below.
 */
export function SectionHeader({
  title,
  count,
  caption,
  onSeeAll,
  compact,
  actionLabel,
  actionIcon,
  actionAccent,
  first,
}: SectionHeaderProps) {
  const { t } = useTranslation();
  const label = actionLabel ?? t("adafin.design.see_all");
  const icon =
    actionIcon === undefined
      ? actionLabel
        ? "chevronDown"
        : "chevronRight"
      : actionIcon;

  // Compact, the whole header is the way in (Watch's shelves): the title,
  // its count and the chevron are one target, read as one button.
  if (compact && onSeeAll) {
    return (
      <Pressable
        onPress={onSeeAll}
        style={({ pressed }) => [
          styles.header,
          first && styles.first,
          pressed && styles.pressed,
        ]}
        accessibilityRole='button'
        accessibilityLabel={[title, count, label].filter(Boolean).join(", ")}
      >
        <View style={styles.titles}>
          <TideText variant='sectionTitle'>
            {title}
            {count ? (
              <TideText variant='bodySmall' color='text3' tabular>
                {"  "}
                {count}
              </TideText>
            ) : null}
          </TideText>
          {caption ? (
            <TideText variant='caption' color='text3' style={styles.caption}>
              {caption}
            </TideText>
          ) : null}
        </View>
        {icon ? (
          <View style={styles.action}>
            <TideIcon name={icon} size={16} color={tide.text2} />
          </View>
        ) : null}
      </Pressable>
    );
  }

  return (
    <View style={[styles.header, first && styles.first]}>
      <View style={styles.titles} accessibilityRole='header' accessible>
        <TideText variant='sectionTitle'>
          {title}
          {count ? (
            <TideText variant='bodySmall' color='text3' tabular>
              {"  "}
              {count}
            </TideText>
          ) : null}
        </TideText>
        {caption ? (
          <TideText variant='caption' color='text3' style={styles.caption}>
            {caption}
          </TideText>
        ) : null}
      </View>
      {onSeeAll ? (
        <Pressable
          onPress={onSeeAll}
          hitSlop={12}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole='button'
          accessibilityLabel={compact ? `${label}, ${title}` : label}
        >
          {compact ? null : (
            <TideText
              variant='bodySmall'
              color={actionAccent ? "accentText" : "text2"}
            >
              {label}
            </TideText>
          )}
          {icon ? (
            <TideIcon name={icon} size={compact ? 16 : 14} color={tide.text2} />
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow,
  },
  first: { paddingTop: 14 },
  titles: { flexShrink: 1 },
  caption: { marginTop: 3 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingBottom: 2,
  },
  pressed: { opacity: 0.6 },
});
