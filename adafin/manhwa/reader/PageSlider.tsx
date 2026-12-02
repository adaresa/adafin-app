import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/adafin/design/colors";
import { TideText } from "@/adafin/design/components/TideText";
import { useTideHaptic } from "@/adafin/design/haptics";
import { sizes } from "@/adafin/design/space";
import { sliderPage } from "./chromeLayout";

const THUMB = 16;
/** The thumb's overhang at either end of the track. */
const INSET = THUMB / 2;
/** Room for "999" in tabular figures beside the track. */
const LABEL_MIN_WIDTH = 26;

export interface PageSliderProps {
  /** The page on screen, 1-based. */
  position: number;
  count: number;
  /** A page was picked: the strip goes there. */
  onSeek: (page: number) => void;
}

/**
 * The page slider of the reader's bottom bar (mockup A): the page, a 3 pt
 * track with the accent fill and a white thumb, the page count. Dragging
 * shows the page under the finger and ticks once per page (brief §5.4); the
 * strip jumps when the finger lifts, so a drag across 60 pages loads one.
 * VoiceOver adjusts it a page at a step and reads "Page 14 of 63".
 */
export function PageSlider({ position, count, onSeek }: PageSliderProps) {
  const { t } = useTranslation();
  const tick = useTideHaptic("select");
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const origin = useRef(0);
  const last = useRef<number | null>(null);

  const shown = dragging ?? position;
  const span = Math.max(0, width - 2 * INSET);
  const share = count > 1 ? (shown - 1) / (count - 1) : 0;

  const pageAt = (pageX: number) =>
    sliderPage(pageX - origin.current - INSET, span, count);

  const move = (event: GestureResponderEvent) => {
    const page = pageAt(event.nativeEvent.pageX);
    if (page !== last.current) {
      if (last.current !== null) tick();
      last.current = page;
      setDragging(page);
    }
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const step = event.nativeEvent.actionName === "increment" ? 1 : -1;
    const page = Math.min(count, Math.max(1, position + step));
    if (page !== position) onSeek(page);
  };

  return (
    <View style={styles.row}>
      <TideText
        variant='secondary'
        color='text2'
        tabular
        maxFontSizeMultiplier={1.6}
        style={[styles.label, styles.start]}
        importantForAccessibility='no'
        accessibilityElementsHidden
      >
        {shown}
      </TideText>
      <View
        style={styles.touch}
        onLayout={(event: LayoutChangeEvent) =>
          setWidth(event.nativeEvent.layout.width)
        }
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={t("adafin.reader.page_slider")}
        accessibilityValue={{
          min: 1,
          max: Math.max(1, count),
          now: position,
          text: t("adafin.reader.page_label", { page: position, count }),
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={onAccessibilityAction}
        onStartShouldSetResponder={() => count > 1}
        onMoveShouldSetResponder={() => count > 1}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          // Touches land on the track's children too; the page is read
          // from the screen position against the track's own left edge.
          const { pageX, locationX } = event.nativeEvent;
          origin.current = pageX - locationX;
          last.current = null;
          move(event);
        }}
        onResponderMove={move}
        onResponderRelease={() => {
          const page = last.current;
          last.current = null;
          setDragging(null);
          if (page !== null && page !== position) onSeek(page);
        }}
        onResponderTerminate={() => {
          last.current = null;
          setDragging(null);
        }}
      >
        <View style={styles.track} pointerEvents='none'>
          <View style={[styles.fill, { width: span * share }]} />
        </View>
        <View
          pointerEvents='none'
          style={[styles.thumb, { left: span * share }]}
        />
      </View>
      <TideText
        variant='secondary'
        color='text2'
        tabular
        maxFontSizeMultiplier={1.6}
        style={[styles.label, styles.end]}
        importantForAccessibility='no'
        accessibilityElementsHidden
      >
        {count}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { minWidth: LABEL_MIN_WIDTH },
  start: { textAlign: "right" },
  end: { textAlign: "left" },
  touch: {
    flex: 1,
    height: sizes.minTarget,
    justifyContent: "center",
  },
  track: {
    marginHorizontal: INSET,
    height: sizes.progressHeight,
    borderRadius: sizes.progressHeight / 2,
    backgroundColor: tide.track,
    overflow: "hidden",
  },
  fill: { height: "100%", backgroundColor: tide.accent },
  thumb: {
    position: "absolute",
    top: (sizes.minTarget - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: "#FFFFFF",
    // A dark edge keeps the thumb's shape on a light bar under Reduce
    // Transparency and on a bright page through the glass.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0, 0, 0, 0.35)",
  },
});
