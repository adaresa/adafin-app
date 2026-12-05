import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import type { CardImage, MediaKind } from "@/utils/media/cardModel";
import { tide, withAlpha } from "../colors";
import { duration } from "../motion";
import { layout } from "../space";
import { AdafinMark } from "./AdafinMark";
import { Button } from "./Button";
import { useAdmittedSource } from "./CardImage";
import { GlassIconButton } from "./GlassIconButton";
import { GlassScene } from "./GlassScene";
import { KindMarker } from "./KindMarker";
import type { TideIconName } from "./TideIcon";
import { TideText } from "./TideText";

export const FEATURED_HERO_HEIGHT = 520;
/**
 * How far a page scrolls before the status bar needs its backdrop: the hero's
 * text block takes about 280 pt from its bottom, and the fade starts a little
 * before.
 */
export const FEATURED_HERO_TEXT_REACH = FEATURED_HERO_HEIGHT - 300;
const MARK_SIZE = 30;
const TITLE_LINES = 2;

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
  trailing?: ReactNode;
  /** The tab's title top left instead of the Adafin mark: the bar does not show it. */
  heading?: string;
  pages?: { count: number; index: number };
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
  trailing,
  heading,
  pages,
  height = FEATURED_HERO_HEIGHT,
  safeAreaTop = true,
}: FeaturedHeroProps) {
  const insets = useSafeAreaInsets();
  const topInset = safeAreaTop ? insets.top : 0;
  const reduceMotion = useReducedMotion();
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
      <View
        style={[styles.top, { top: topInset + 6 }]}
        pointerEvents='box-none'
      >
        {heading ? (
          <TideText
            variant='largeTitle'
            accessibilityRole='header'
            numberOfLines={1}
            style={styles.heading}
          >
            {heading}
          </TideText>
        ) : (
          <AdafinMark
            size={MARK_SIZE}
            color={tide.text}
            accessibilityLabel='Adafin'
          />
        )}
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      </View>

      <View style={styles.bottom} pointerEvents='box-none'>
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
        {pages && pages.count > 1 ? (
          <View
            style={styles.dots}
            accessible
            accessibilityLabel={`${pages.index + 1} / ${pages.count}`}
          >
            {Array.from({ length: pages.count }, (_, i) => (
              <View
                key={i}
                style={[styles.dot, i === pages.index && styles.dotOn]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </GlassScene>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 0, width: "100%", backgroundColor: tide.bg },
  top: {
    position: "absolute",
    left: layout.screenMargin,
    right: layout.screenMargin,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  trailing: { flexDirection: "row", gap: 10 },
  // A soft shadow keeps the title readable on a light cover.
  heading: {
    flexShrink: 1,
    textShadowColor: "rgba(0, 0, 0, 0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  bottom: {
    position: "absolute",
    left: layout.screenMargin,
    right: layout.screenMargin,
    bottom: 22,
  },
  title: { marginTop: 10 },
  meta: { marginTop: 8 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 18,
  },
  primary: { flex: 1 },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 18,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.35)",
  },
  dotOn: { width: 18, backgroundColor: tide.text },
});
