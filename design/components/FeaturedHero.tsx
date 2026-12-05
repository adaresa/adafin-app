import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import type { CardImage, MediaKind } from "@/utils/media/cardModel";
import { tide, withAlpha } from "../colors";
import { duration } from "../motion";
import { layout } from "../space";
import { useReduceMotion } from "../useReduceMotion";
import { Button } from "./Button";
import { useAdmittedSource } from "./CardImage";
import { GlassIconButton } from "./GlassIconButton";
import { GlassScene } from "./GlassScene";
import { KindMarker } from "./KindMarker";
import { PAGE_DOTS_HEIGHT, PageDots } from "./PageDots";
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
const BOTTOM_INSET = 22;
const DOTS_GAP = 18;

/** The fade from the artwork into the page: a light scrim under the status bar, clear in the middle, bg under the text. */
const FADE = {
  colors: [
    withAlpha(tide.bg, 0.35),
    withAlpha(tide.bg, 0),
    withAlpha(tide.bg, 0),
    withAlpha(tide.bg, 0.82),
    withAlpha(tide.bg, 0.94),
    tide.bg,
  ],
  locations: [0, 0.2, 0.38, 0.6, 0.75, 1],
} as const;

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
  };
  onPress?: () => void;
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
  header,
  paged = false,
  height = FEATURED_HERO_HEIGHT,
  safeAreaTop = true,
}: FeaturedHeroProps) {
  const insets = useSafeAreaInsets();
  const topInset = safeAreaTop ? insets.top : 0;
  const reduceMotion = useReduceMotion();
  // A manhwa cover waits for its slot of the bridge's request budget.
  const { source } = useAdmittedSource(image);
  return (
    // A glass scene with the artwork as its backdrop: the round glass
    // buttons blur the art on Android too.
    <GlassScene
      style={[styles.hero, { height: height + topInset }]}
      backdrop={
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onPress}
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
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              contentPosition='top'
              cachePolicy='memory-disk'
              transition={reduceMotion ? 0 : duration.base}
            />
          ) : null}
          <LinearGradient
            colors={FADE.colors}
            locations={FADE.locations}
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
            onPress={action.onPress}
            style={styles.primary}
          />
          {secondaryAction ? (
            <GlassIconButton
              icon={secondaryAction.icon}
              accessibilityLabel={secondaryAction.accessibilityLabel}
              onPress={secondaryAction.onPress}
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
export function FeaturedHeroDots(props: {
  count: number;
  position: SharedValue<number>;
  index: number;
}) {
  return (
    <View style={styles.dots} pointerEvents='none'>
      <PageDots {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 0, width: "100%", backgroundColor: tide.bg },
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
