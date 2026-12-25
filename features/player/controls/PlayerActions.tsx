import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { PLAYER_CHROME } from "./constants";

export interface PlayerAction {
  key: string;
  icon: TideIconName;
  label: string;
  onPress: () => void;
}

/** Past this the longest label would be cut off on a narrow phone. */
const LABEL_MAX_FONT_SCALE = 1.15;

/** The named actions under the scrubber: labels beside the icons in landscape, below them in portrait. */
export const PlayerActions: FC<{
  actions: PlayerAction[];
  wide: boolean;
}> = ({ actions, wide }) => (
  <View style={[styles.row, wide && styles.rowWide]}>
    {actions.map((action) => (
      <PressableScale
        key={action.key}
        onPress={action.onPress}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={action.label}
        style={[styles.action, wide ? styles.actionWide : styles.actionNarrow]}
      >
        <TideIcon name={action.icon} size={22} color={tide.text} />
        <TideText
          variant={wide ? "buttonSmall" : "caption"}
          numberOfLines={1}
          adjustsFontSizeToFit={!wide}
          minimumFontScale={0.8}
          maxFontSizeMultiplier={LABEL_MAX_FONT_SCALE}
        >
          {action.label}
        </TideText>
      </PressableScale>
    ))}
  </View>
);

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center" },
  rowWide: { justifyContent: "space-evenly" },
  action: {
    minHeight: PLAYER_CHROME.TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  actionWide: { flexDirection: "row", gap: 8, paddingHorizontal: 12 },
  // Two actions keep to the middle rather than to the edges.
  // Equal columns: grown from their labels' widths, three of them stood against each other.
  actionNarrow: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    maxWidth: 132,
    gap: 5,
    paddingVertical: 6,
  },
});
