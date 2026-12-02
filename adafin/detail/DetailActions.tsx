import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { DETAIL_ACTIONS_LIST_SCALE } from "@/adafin/constants";
import { tide } from "@/adafin/design/colors";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { layout, sizes } from "@/adafin/design/space";

export interface DetailAction {
  key: string;
  /** The word under the glyph: "Season 2", "Watched", "Favorite", "More". */
  label: string;
  icon?: TideIconName;
  /** Drawn in accent: a favourite, a watched title. */
  active?: boolean;
  onPress?: () => void;
  /** What VoiceOver reads, when the label alone is not enough. */
  accessibilityLabel?: string;
  /**
   * A control of its own in place of the glyph (the download control, a
   * menu). It carries its own label and press; the word under it is only
   * drawn.
   */
  control?: ReactNode;
  /**
   * Wraps the whole cell, for a menu whose trigger is the cell (the More
   * menu, upstream's PlatformDropdown).
   */
  wrap?: (cell: ReactNode) => ReactNode;
}

/**
 * The template's slot 4 (design brief §4.4): up to four actions, glyph over
 * a word. From the accessibility text sizes up they become a list (§5.6).
 */
export function DetailActions({ actions }: { actions: DetailAction[] }) {
  const { fontScale } = useWindowDimensions();
  const asList = fontScale >= DETAIL_ACTIONS_LIST_SCALE;
  if (actions.length === 0) return null;
  return (
    <View style={asList ? styles.list : styles.row}>
      {actions.map((action) => {
        const cell = <ActionCell action={action} asList={asList} />;
        return (
          <View key={action.key} style={asList ? undefined : styles.slot}>
            {action.wrap ? action.wrap(cell) : cell}
          </View>
        );
      })}
    </View>
  );
}

function ActionCell({
  action,
  asList,
}: {
  action: DetailAction;
  asList: boolean;
}) {
  const color = action.active ? tide.accentText : tide.text;
  const word = (
    <TideText
      variant={asList ? "body" : "caption"}
      color='text2'
      numberOfLines={asList ? 2 : 1}
      style={asList ? styles.listLabel : styles.label}
      accessibilityElementsHidden={Boolean(action.control)}
      importantForAccessibility={action.control ? "no" : "auto"}
    >
      {action.label}
    </TideText>
  );

  if (action.control) {
    return (
      <View style={asList ? styles.listCell : styles.cell}>
        <View style={styles.controlBox}>{action.control}</View>
        {word}
      </View>
    );
  }

  return (
    <Pressable
      onPress={action.onPress}
      disabled={!action.onPress}
      accessibilityRole='button'
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={
        action.active !== undefined ? { selected: action.active } : undefined
      }
      style={({ pressed }) => [
        asList ? styles.listCell : styles.cell,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.controlBox}>
        {action.icon ? (
          <TideIcon name={action.icon} size={24} color={color} />
        ) : null}
      </View>
      {word}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 4,
  },
  slot: { flex: 1 },
  cell: {
    alignItems: "center",
    gap: 2,
    minHeight: sizes.minTarget + 18,
  },
  controlBox: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { textAlign: "center" },
  list: { paddingTop: 12, paddingHorizontal: layout.screenMargin - 10 },
  listCell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: sizes.minTarget,
  },
  listLabel: { flex: 1 },
  pressed: { opacity: 0.6 },
});
