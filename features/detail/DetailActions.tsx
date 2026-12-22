import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { DETAIL_ACTIONS_LIST_SCALE } from "@/constants/Detail";
import { tide } from "@/design/colors";
import type { ControlCell } from "@/design/components/DownloadControl";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import type { TideHapticEvent } from "@/design/haptics";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { layout, sizes } from "@/design/space";

export interface DetailAction {
  key: string;
  /** The word under the glyph: "Season 2", "Watched", "Favorite", "More". */
  label: string;
  icon?: TideIconName;
  /** Drawn in accent: a favourite, a watched title. */
  active?: boolean;
  onPress?: () => void;
  /** A haptic with the tap, for a toggle whose own action plays none. */
  haptic?: TideHapticEvent;
  /** What VoiceOver reads, when the label alone is not enough. */
  accessibilityLabel?: string;
  /**
   * Its own button in place of the cell's, with its own label and press. It
   * draws the word it is handed, so the glyph and the word are one target.
   */
  control?: (cell: ControlCell) => ReactNode;
  /** Wraps the whole cell, for a menu triggered by it (More, PlatformDropdown). */
  wrap?: (cell: ReactNode) => ReactNode;
}

/** Up to four actions, glyph over a word; a list from the accessibility sizes up. */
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
    return action.control({
      word,
      style: asList ? styles.listCell : styles.cell,
    });
  }

  const toggle = action.active !== undefined;
  return (
    <PressableScale
      onPress={action.onPress}
      disabled={!action.onPress}
      // Its glyph pops when the state lands.
      haptic={action.haptic}
      scale={asList ? undefined : PRESS_SCALE_SMALL}
      accessibilityRole='button'
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={toggle ? { selected: action.active } : undefined}
      style={asList ? styles.listCell : styles.cell}
    >
      {action.icon ? (
        <StateTransition
          stateKey={action.icon}
          popFrom={popFrom.glyph}
          style={styles.controlBox}
        >
          <TideIcon name={action.icon} size={24} color={color} />
        </StateTransition>
      ) : (
        <View style={styles.controlBox} />
      )}
      {word}
    </PressableScale>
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
});
