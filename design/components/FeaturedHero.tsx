import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import type { CardImage, MediaKind } from "@/utils/media/cardModel";
import { tide, topScrim, withAlpha } from "../colors";
import { duration } from "../motion";
import { layout } from "../space";
import { type } from "../type";
import { useReduceMotion } from "../useReduceMotion";
import { useTap } from "../useTap";
import { Button } from "./Button";
import { useAdmittedSource } from "./CardImage";
import { GlassIconButton } from "./GlassIconButton";
import { GlassScene } from "./GlassScene";
import { KindMarker } from "./KindMarker";
import { PAGE_DOTS_HEIGHT, PageDots, type PageDotsProps } from "./PageDots";
import { TAB_HEADER_DISC } from "./TabHeader";
import type { TideIconName } from "./TideIcon";
import { TideText } from "./TideText";

export const FEATURED_HERO_HEIGHT = 520;
/**
 * How far a page scrolls before the status bar needs its backdrop: the hero's
 * text block takes about 280 pt from its bottom, and the fade starts a little
 * before.
 */
export const FEATURED_HERO_TEXT_REACH = FEATURED_HERO_HEIGHT - 300;
const TITLE_LINES = 2;
/** It is large to begin with: past this a long word no longer fits a line and breaks. */
const TITLE_MAX_FONT_SCALE = 1.25;
const BOTTOM_INSET = 22;
const DOTS_GAP = 18;
/** How far above the hero's bottom edge the artwork stops. */
const ARTWORK_CLEARANCE = 2;

/** The fade from the artwork into the page: a scrim behind the status bar and the tab's header, clear in the middle, bg under the text. */
const FADE_COLORS = [
  ...topScrim,
  withAlpha(tide.bg, 0),
  withAlpha(tide.bg, 0.82),
  withAlpha(tide.bg, 0.94),
  tide.bg,
] as const;

/** What the text block gains in height with larger text, so the fade can start that much higher. */
const textGrowth = (fontScale: number) =>
  Math.max(0, Math.min(fontScale, TITLE_MAX_FONT_SCALE) - 1) *
    TITLE_LINES *
    (type.largeTitle.lineHeight ?? 0) +
  Math.max(0, fontScale - 1) *
    (type.eyebrow.lineHeight + type.secondary.lineHeight);

const fadeLocations = (
  statusBar: number,
  height: number,
  fontScale: number,
) => {
  const lift = textGrowth(fontScale) / height;
  return [
    0,
    Math.min((statusBar + TAB_HEADER_DISC) / height, 0.25),
    Math.max(0.38 - lift, 0.27),
    Math.max(0.6 - lift, 0.45),
    0.75 - lift / 2,
    1,
  ] as const;
};

export interface FeaturedHeroProps {
  image: CardImage;
  eyebrow: string;
  title: string;
  kind: MediaKind;
  meta: string;
  action: { label: string; icon?: TideIconName; onPress?: () => void };
  secondaryAction?: {
    icon: TideIconName;
    accessibilityLabel: string;
    onPress?: () => void;
    /** Its icon says a state it changes, and pops in when it does. */
    pop?: boolean;
  };
  onPress?: () => void;
  onLongPress?: () => void;
  /**
   * The tab's header (`TabHeader`), over the artwork; it keeps clear of the
   * status bar itself. A pager leaves it out and draws one over its pages.
   */
  header?: ReactNode;
  /** One of a pager's pages: leaves room under the buttons for `FeaturedHeroDots`. */
  paged?: boolean;
  height?: number;
  safeAreaTop?: boolean;
}

export function FeaturedHero({
  image,
  eyebrow,
  title,
  kind,
  meta,
  action,
  secondaryAction,
  onPress,
  onLongPress,
  header,
  paged = false,
  height = FEATURED_HERO_HEIGHT,
  safeAreaTop = true,
}: FeaturedHeroProps) {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const topInset = safeAreaTop ? insets.top : 0;
  const reduceMotion = useReduceMotion();
  const { area, tap } = useTap();
  // A manhwa cover waits for its slot of the bridge's request budget.
  const { source } = useAdmittedSource(image);
  return (
    // A glass scene with the artwork as its backdrop: the round glass
    // buttons blur the art on Android too.
    <GlassScene
      {...area}
      style={[styles.hero, { height: height + topInset }]}
      backdrop={
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onPress && tap(onPress)}
          onLongPress={onLongPress}
          disabled={!onPress}
          accessibilityRole={onPress ? "button" : undefined}
          accessibilityLabel={`${eyebrow}, ${title}, ${meta}`}
        >
          {source ? (
            <Image
              source={source}
              placeholder={
                image.blurhash ? { blurhash: image.blurhash } : undefined
              }
              style={styles.artwork}
              contentFit='cover'
              contentPosition='top'
              cachePolicy='memory-disk'
              transition={reduceMotion ? 0 : duration.base}
            />
          ) : null}
          <LinearGradient
            colors={FADE_COLORS}
            locations={fadeLocations(topInset, height + topInset, fontScale)}
            style={StyleSheet.absoluteFill}
          />
        </Pressable>
      }
    >
      {header ? (
        <View style={styles.top} pointerEvents='box-none'>
          {header}
        </View>
      ) : null}

      <View
        style={[styles.bottom, paged && styles.bottomPaged]}
        pointerEvents='box-none'
      >
        <TideText variant='eyebrow' color='accentText'>
          {eyebrow}
        </TideText>
        <TideText
          variant='largeTitle'
          numberOfLines={TITLE_LINES}
          maxFontSizeMultiplier={TITLE_MAX_FONT_SCALE}
          accessibilityRole='header'
          style={styles.title}
        >
          {title}
        </TideText>
        <View style={styles.meta}>
          <KindMarker kind={kind} label={meta} variant='secondary' />
        </View>
        <View style={styles.actions}>
          <Button
            label={action.label}
            icon={action.icon}
            onPress={action.onPress && tap(action.onPress)}
            style={styles.primary}
          />
          {secondaryAction ? (
            <GlassIconButton
              icon={secondaryAction.icon}
              accessibilityLabel={secondaryAction.accessibilityLabel}
              onPress={secondaryAction.onPress}
              pop={secondaryAction.pop}
              size={50}
            />
          ) : null}
        </View>
      </View>
    </GlassScene>
  );
}

/**
 * A pager's dots, drawn once over its pages where `paged` left room, so they
 * stay put while the pages slide.
 */
export function FeaturedHeroDots(props: PageDotsProps) {
  return (
    <View
      style={styles.dots}
      pointerEvents={props.onSelect ? "box-none" : "none"}
    >
      <PageDots {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 0, width: "100%", backgroundColor: tide.bg },
  // It stops short of the bottom edge, where the fade is the page's own
  // colour: an edge that falls between two pixels (mid-scroll, under a pull
  // to refresh) would otherwise blend the artwork into a thin light line.
  artwork: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: ARTWORK_CLEARANCE,
  },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  bottom: {
    position: "absolute",
    left: layout.screenMargin,
    right: layout.screenMargin,
    bottom: BOTTOM_INSET,
  },
  bottomPaged: { paddingBottom: DOTS_GAP + PAGE_DOTS_HEIGHT },
  title: { marginTop: 10 },
  meta: { marginTop: 8 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 18,
  },
  primary: { flex: 1 },
  dots: { position: "absolute", left: 0, right: 0, bottom: BOTTOM_INSET },
});
