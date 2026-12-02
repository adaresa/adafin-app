import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { CardModel, UnitModel } from "@/adafin/media/cardModel";
import { tide } from "../colors";
import { hairline, layout, sizes } from "../space";
import { CardImage } from "./CardImage";
import { ProgressOverlay, useCardPress } from "./cardParts";
import { DownloadControl, type DownloadControlProps } from "./DownloadControl";
import { PressableScale } from "./PressableScale";
import { TideText } from "./TideText";

export interface UnitRowProps {
  unit: UnitModel;
  /** The trailing download control; absent where a unit can't download. */
  download?: DownloadControlProps;
  /**
   * Drawn in the control's place instead: a control that owns its own flow
   * (upstream's video download sheet, M11) and draws `DownloadControl`.
   */
  trailing?: ReactNode;
  onPress?: (unit: CardModel) => void;
  /** Mark watched or read, and the rest of the unit's menu. */
  onLongPress?: (unit: CardModel) => void;
  /**
   * The unit open right now (the reader's Chapters sheet, M14): drawn on
   * accentSoft with an accent edge, and read out as selected.
   */
  current?: boolean;
}

/**
 * One episode or chapter on a detail page (design brief §4.4 slot 6; mockup
 * show and manhwa detail): a 16:9 thumbnail, the title, length · status
 * ("New" in accent), and the download control. The row and its control are
 * two VoiceOver elements, so the control stays reachable.
 */
export function UnitRow({
  unit,
  download,
  trailing,
  onPress,
  onLongPress,
  current,
}: UnitRowProps) {
  const { fontScale } = useWindowDimensions();
  const press = useCardPress(unit, onPress);
  const line2 = [unit.detail, unit.statusLabel].filter(Boolean);

  return (
    <View style={[styles.row, current && styles.current]}>
      {current ? <View style={styles.currentEdge} /> : null}
      <PressableScale
        style={styles.main}
        onPress={press}
        onLongPress={onLongPress ? () => onLongPress(unit) : undefined}
        disabled={!press && !onLongPress}
        accessibilityRole={press ? "button" : undefined}
        accessibilityLabel={unit.accessibilityLabel}
        accessibilityState={current ? { selected: true } : undefined}
      >
        <View style={styles.thumb}>
          <CardImage image={unit.wide} placeholder={unit.rowTitle}>
            <ProgressOverlay card={unit} />
          </CardImage>
        </View>
        <View style={styles.text}>
          <TideText variant='rowTitle' numberOfLines={fontScale > 1 ? 2 : 1}>
            {unit.rowTitle}
          </TideText>
          {line2.length > 0 ? (
            <TideText
              variant='secondary'
              color='text2'
              numberOfLines={fontScale > 1 ? 2 : 1}
              tabular
              style={styles.line2}
            >
              {unit.detail}
              {unit.detail && unit.statusLabel ? " · " : ""}
              {unit.statusLabel ? (
                <TideText
                  variant='secondary'
                  color={
                    current || unit.status === "new" ? "accentText" : "text2"
                  }
                >
                  {unit.statusLabel}
                </TideText>
              ) : null}
            </TideText>
          ) : null}
        </View>
      </PressableScale>
      {trailing ?? (download ? <DownloadControl {...download} /> : null)}
    </View>
  );
}

/** The hairline between unit rows, starting under the text. */
export function UnitSeparator() {
  return <View style={styles.separator} />;
}

const THUMB_GAP = 12;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: layout.screenMargin,
    // The control's 44 pt target already pads its glyph.
    paddingRight:
      layout.screenMargin - (sizes.minTarget - sizes.downloadGlyph) / 2,
    paddingVertical: layout.rowPadding,
  },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: THUMB_GAP,
  },
  current: { backgroundColor: tide.accentSoft },
  currentEdge: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: tide.accent,
  },
  thumb: { width: sizes.unitThumbWidth },
  text: { flex: 1, minWidth: 0 },
  line2: { marginTop: 3 },
  separator: {
    height: hairline.width,
    backgroundColor: tide.line,
    marginLeft: layout.screenMargin + sizes.unitThumbWidth + THUMB_GAP,
  },
});
