import { LinearGradient } from "expo-linear-gradient";
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import {
  DETAIL_HERO_BLUR_RADIUS,
  DETAIL_HERO_MIN_HEIGHT,
  DETAIL_POSTER_OVERLAP,
  DETAIL_POSTER_WIDTH,
} from "@/constants/Detail";
import { tide, withAlpha } from "@/design/colors";
import { CardImage, useAdmittedSource } from "@/design/components/CardImage";
import { KindMarker } from "@/design/components/KindMarker";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { elevation, layout } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import type {
  CardImage as CardImageModel,
  MediaKind,
} from "@/utils/media/cardModel";

// A soft scrim behind the clock and the header's buttons, which have no other
// backing over a bright picture; clear, then bg under the title.
const FADE = {
  colors: [
    withAlpha(tide.bg, 0.62),
    withAlpha(tide.bg, 0.46),
    withAlpha(tide.bg, 0),
    withAlpha(tide.bg, 0.8),
    withAlpha(tide.bg, 0.96),
    tide.bg,
  ],
  locations: [0, 0.18, 0.42, 0.62, 0.8, 1],
} as const;

/** The blurred cover is darkened a little so the title reads on any art. */
const BLUR_DIM = "rgba(7, 6, 10, 0.25)";

export interface DetailHeroProps {
  /** Landscape artwork; absent, the poster is blurred behind. */
  backdrop?: CardImageModel;
  /** The 2:3 poster or cover that overlaps the hero. */
  poster: CardImageModel;
  kind: MediaKind;
  /** The kind marker's words: "Show", "Movie · 2024", "S2 · E4". */
  eyebrow: string;
  title: string;
  /** The row with the poster and the title, for the header to take over from. */
  onTitleLayout?: (event: LayoutChangeEvent) => void;
  /** One meta line, joined with " · ". */
  meta: readonly string[];
  /** The poster opens something (an episode's series). */
  onPosterPress?: () => void;
  posterAccessibilityLabel?: string;
}

/** A title without a backdrop, and every manhwa series, gets its cover blurred behind. */
export function DetailHero({
  backdrop,
  poster,
  kind,
  eyebrow,
  title,
  onTitleLayout,
  meta,
  onPosterPress,
  posterAccessibilityLabel,
}: DetailHeroProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const blurred = !backdrop?.uri;
  const art = blurred ? poster : backdrop;
  const { source } = useAdmittedSource(art);
  // 16:9 of the width under the status bar, with a minimum height.
  const height = Math.max(
    DETAIL_HERO_MIN_HEIGHT,
    Math.round((width * 9) / 16) + insets.top,
  );
  const metaLine = meta.filter(Boolean).join(" · ");

  return (
    <View>
      <View style={[styles.hero, { height }]}>
        {source ? (
          <Image
            source={source}
            placeholder={
              !blurred && art.blurhash ? { blurhash: art.blurhash } : undefined
            }
            style={StyleSheet.absoluteFill}
            contentFit='cover'
            contentPosition={blurred ? "center" : "top"}
            blurRadius={blurred ? DETAIL_HERO_BLUR_RADIUS : undefined}
            cachePolicy='memory-disk'
            transition={reduceMotion ? 0 : duration.base}
            accessibilityElementsHidden
            importantForAccessibility='no-hide-descendants'
          />
        ) : null}
        {blurred && source ? (
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: BLUR_DIM }]}
          />
        ) : null}
        <LinearGradient
          colors={FADE.colors}
          locations={FADE.locations}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <View style={styles.identity} onLayout={onTitleLayout}>
        <Pressable
          style={styles.poster}
          onPress={onPosterPress}
          disabled={!onPosterPress}
          accessibilityRole={onPosterPress ? "button" : undefined}
          accessibilityLabel={
            onPosterPress ? posterAccessibilityLabel : undefined
          }
          accessibilityElementsHidden={!onPosterPress}
          importantForAccessibility={
            onPosterPress ? "auto" : "no-hide-descendants"
          }
        >
          <CardImage image={poster} placeholder={title} />
        </Pressable>
        <View style={styles.text}>
          <KindMarker kind={kind} label={eyebrow} variant='eyebrow' />
          <TideText
            variant='detailTitle'
            accessibilityRole='header'
            numberOfLines={4}
            style={styles.title}
          >
            {title}
          </TideText>
          {metaLine ? (
            <TideText
              variant='secondary'
              color='text2'
              tabular
              style={styles.meta}
            >
              {metaLine}
            </TideText>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: "100%", overflow: "hidden", backgroundColor: tide.bg },
  identity: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 16,
    paddingHorizontal: layout.screenMargin,
    marginTop: -DETAIL_POSTER_OVERLAP,
  },
  poster: {
    width: DETAIL_POSTER_WIDTH,
    borderRadius: 9,
    backgroundColor: tide.surface,
    ...elevation.overlap,
  },
  text: { flex: 1, minWidth: 0, paddingBottom: 2 },
  title: { marginTop: 7 },
  meta: { marginTop: 6 },
});
