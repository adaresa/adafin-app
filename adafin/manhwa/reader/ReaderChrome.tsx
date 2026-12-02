import { BlurView } from "expo-blur";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide, withAlpha } from "@/adafin/design/colors";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { duration } from "@/adafin/design/motion";
import { hairline, sizes } from "@/adafin/design/space";
import { useReduceTransparency } from "@/adafin/design/useReduceTransparency";
import { railThumbTop } from "./chromeLayout";
import { PageSlider } from "./PageSlider";

/**
 * Text in the bars grows with Dynamic Type up to here; past it a bar would
 * cover a third of the page. iOS's large-content viewer is native work.
 */
const BAR_MAX_FONT_SCALE = 1.6;
/** Over the iOS blur: the page shows through dimly, bright pages included. */
const BAR_TINT = withAlpha(tide.bg, 0.72);
/** Without a blur (Android): nearly opaque, so bright pages can't wash it out. */
const BAR_SOLID = withAlpha(tide.bg, 0.94);
const RAIL_WIDTH = 3;
const RAIL_THUMB = 36;
/** The rail keeps clear of the corners, where the bars were. */
const RAIL_INSET = 72;

const BarSurface: React.FC<{ edge: "top" | "bottom" }> = ({ edge }) => {
  const reduceTransparency = useReduceTransparency();
  const border = edge === "top" ? styles.borderBottom : styles.borderTop;
  // Reduce Transparency: glass becomes surface (brief §5.6).
  if (reduceTransparency) {
    return (
      <View
        pointerEvents='none'
        style={[StyleSheet.absoluteFill, styles.solid, border]}
      />
    );
  }
  if (Platform.OS !== "ios") {
    return (
      <View
        pointerEvents='none'
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: BAR_SOLID },
          border,
        ]}
      />
    );
  }
  return (
    <View pointerEvents='none' style={[StyleSheet.absoluteFill, border]}>
      <BlurView
        intensity={60}
        tint='systemChromeMaterialDark'
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: BAR_TINT }]} />
    </View>
  );
};

const IconButton: React.FC<{
  icon: TideIconName;
  label: string;
  onPress?: () => void;
}> = ({ icon, label, onPress }) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole='button'
    accessibilityLabel={label}
    accessibilityState={{ disabled: !onPress }}
    style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
  >
    <TideIcon
      name={icon}
      size={icon === "chevronLeft" ? 22 : 24}
      color={onPress ? tide.text : tide.text3}
    />
  </Pressable>
);

/** "‹ Ch. 51" and "Ch. 53 ›": a chapter step, or room kept for one. */
const ChapterStep: React.FC<{
  direction: "previous" | "next";
  step?: ChapterStepTarget;
}> = ({ direction, step }) => {
  const { t } = useTranslation();
  const side = direction === "previous" ? styles.stepStart : styles.stepEnd;
  if (!step) return <View style={[styles.step, side]} />;
  const label = t("adafin.reader.chapter_short", { number: step.number });
  return (
    <Pressable
      onPress={step.onPress}
      accessibilityRole='button'
      accessibilityLabel={t(
        direction === "previous"
          ? "adafin.reader.previous_chapter_number"
          : "adafin.reader.next_chapter_number",
        { number: step.number },
      )}
      hitSlop={6}
      style={({ pressed }) => [
        styles.step,
        side,
        styles.stepRow,
        pressed && styles.pressed,
      ]}
    >
      {direction === "previous" ? (
        <TideIcon name='chevronLeft' size={16} color={tide.text} />
      ) : null}
      <TideText
        variant='rowTitle'
        numberOfLines={1}
        maxFontSizeMultiplier={BAR_MAX_FONT_SCALE}
        style={styles.stepText}
      >
        {label}
      </TideText>
      {direction === "next" ? (
        <TideIcon name='chevronRight' size={16} color={tide.text} />
      ) : null}
    </Pressable>
  );
};

export interface ChapterStepTarget {
  /** The chapter number as the server spells it. */
  number: string;
  onPress: () => void;
}

/** The thin rail on the right edge while the bars are hidden. */
const Rail: React.FC<{ position: number; count: number }> = ({
  position,
  count,
}) => {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  return (
    <View
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      style={[
        styles.rail,
        {
          top: insets.top + RAIL_INSET,
          bottom: insets.bottom + RAIL_INSET,
          right: insets.right + 3,
        },
      ]}
    >
      <View
        style={[
          styles.railThumb,
          { top: railThumbTop(position, count, height, RAIL_THUMB) },
        ]}
      />
    </View>
  );
};

interface Props {
  visible: boolean;
  /** "Chapter 52". */
  title: string;
  /** The series. */
  subtitle?: string;
  position: number;
  count: number;
  onBack: () => void;
  /** Absent at the series' ends (or offline, the downloads' ends). */
  previous?: ChapterStepTarget;
  next?: ChapterStepTarget;
  /** Opens the Chapters sheet; no button without it. */
  onChapters?: () => void;
  /** Jumps the strip to a page; no slider without it. */
  onSeek?: (page: number) => void;
  /** The chapter's download control, between the chapter steps. */
  download?: ReactNode;
}

/**
 * The reader's chrome (design brief §4.6; mockup A "Reader"): on top, back,
 * "Chapter N" over the series and the Chapters button; below, the page
 * slider, then the previous and next chapters around the download control.
 * Both bars are the dark system material over the page, solid under Reduce
 * Transparency and on Android, so they read the same over white and black
 * pages. A tap on the middle of the page shows and hides them (a cross-fade,
 * skipped under Reduce Motion); hidden, a thin rail on the right edge shows
 * the position and takes no touches.
 */
export const ReaderChrome: React.FC<Props> = ({
  visible,
  title,
  subtitle,
  position,
  count,
  onBack,
  previous,
  next,
  onChapters,
  onSeek,
  download,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  if (!visible) {
    return count > 0 ? <Rail position={position} count={count} /> : null;
  }

  const fade = FadeIn.duration(duration.fast);
  const out = FadeOut.duration(duration.fast);
  const hasBottom = count > 0 || previous || next || download;

  return (
    <>
      <Animated.View
        entering={fade}
        exiting={out}
        style={[
          styles.top,
          {
            paddingTop: insets.top + 2,
            paddingLeft: insets.left + 4,
            paddingRight: insets.right + 4,
          },
        ]}
      >
        <BarSurface edge='top' />
        <IconButton
          icon='chevronLeft'
          label={t("adafin.reader.back")}
          onPress={onBack}
        />
        <View style={styles.titles} accessible accessibilityRole='header'>
          <TideText
            variant='barTitle'
            numberOfLines={1}
            maxFontSizeMultiplier={BAR_MAX_FONT_SCALE}
            style={styles.center}
          >
            {title}
          </TideText>
          {subtitle ? (
            <TideText
              variant='caption'
              color='text2'
              numberOfLines={1}
              maxFontSizeMultiplier={BAR_MAX_FONT_SCALE}
              style={[styles.center, styles.subtitle]}
            >
              {subtitle}
            </TideText>
          ) : null}
        </View>
        {onChapters ? (
          <IconButton
            icon='chapters'
            label={t("adafin.reader.chapters")}
            onPress={onChapters}
          />
        ) : (
          <View style={styles.icon} />
        )}
      </Animated.View>
      {hasBottom ? (
        <Animated.View
          entering={fade}
          exiting={out}
          style={[
            styles.bottom,
            {
              paddingBottom: Math.max(insets.bottom, 10),
              paddingLeft: insets.left + 16,
              paddingRight: insets.right + 16,
            },
          ]}
        >
          <BarSurface edge='bottom' />
          {count > 0 && onSeek ? (
            <PageSlider position={position} count={count} onSeek={onSeek} />
          ) : null}
          {previous || next || download ? (
            <View style={styles.steps}>
              <ChapterStep direction='previous' step={previous} />
              <View style={styles.middle}>{download}</View>
              <ChapterStep direction='next' step={next} />
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 6,
  },
  bottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 4,
  },
  solid: { backgroundColor: tide.surface },
  borderBottom: {
    borderBottomWidth: hairline.width,
    borderBottomColor: hairline.color,
  },
  borderTop: { borderTopWidth: hairline.width, borderTopColor: hairline.color },
  icon: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.55 },
  titles: { flex: 1, paddingHorizontal: 4 },
  center: { textAlign: "center" },
  subtitle: { marginTop: 1 },
  steps: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.minTarget,
  },
  step: { flex: 1, minHeight: sizes.minTarget },
  stepStart: { justifyContent: "flex-start" },
  stepEnd: { justifyContent: "flex-end" },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  stepText: { flexShrink: 1 },
  middle: {
    minWidth: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  rail: {
    position: "absolute",
    width: RAIL_WIDTH,
    borderRadius: RAIL_WIDTH / 2,
    // Mid grey with a dark edge: visible on white pages and on black ones.
    backgroundColor: "rgba(140, 140, 150, 0.45)",
  },
  railThumb: {
    position: "absolute",
    left: -0.5,
    right: -0.5,
    height: RAIL_THUMB,
    borderRadius: RAIL_WIDTH / 2,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0, 0, 0, 0.5)",
  },
});
