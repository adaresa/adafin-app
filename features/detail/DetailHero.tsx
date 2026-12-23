import { LinearGradient } from "expo-linear-gradient";
import {
  type LayoutChangeEvent,
  Platform,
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
import { tide, topScrim, withAlpha } from "@/design/colors";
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

/** Down to Android's back arrow, which has no disc of its own as iPhone's has. */
const SCRIM_BELOW_STATUS_BAR = Platform.OS === "android" ? 36 : 0;
/** Where the picture has faded far enough for a solid bar to meet it unseen. */
const PICTURE_END = 0.78;

// A soft scrim behind the clock and the back button, then the picture, then bg
// under the title.
const FADE_COLORS = [
  ...topScrim,
  withAlpha(tide.bg, 0.08),
  withAlpha(tide.bg, 0.8),
  withAlpha(tide.bg, 0.96),
  tide.bg,
] as const;

const fadeLocations = (statusBar: number, height: number) => {
  const held = Math.min((statusBar + SCRIM_BELOW_STATUS_BAR) / height, 0.3);
  return [0, held, held + 0.17, 0.62, 0.8, 1] as const;
};

/** The blurred cover is darkened a little so the title reads on any art. */
const BLUR_DIM = "rgba(7, 6, 10, 0.25)";

/** The longest value kept on one line: "1 h 36 min", "2 seasons". A longer name may need to wrap. */
const UNBROKEN_LENGTH = 12;

const unbroken = (value: string) =>
  value.length > UNBROKEN_LENGTH ? value : value.replaceAll(" ", "\u00a0");

export interface DetailHeroProps {
  /** Landscape artwork; absent, the poster is blurred behind. */
  backdrop?: CardImageModel;
  /** The 2:3 poster or cover that overlaps the hero. */
  poster: CardImageModel;
  kind: MediaKind;
  /** The kind marker's words: "Show", "Movie · 2024", "S2 · E4". */
  eyebrow: string;
  title: string;
  /** From the end of the picture to the end of the title, for the header to take over from. */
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
  const window = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const blurred = !backdrop?.uri;
  const art = blurred ? poster : backdrop;
  const { source } = useAdmittedSource(art);
  // 16:9 of the width under the status bar, with a minimum height. The window's short side: a page
  // under a closing sideways video is told its new width late, and a sideways tablet has no room for more.
  const width = Math.min(window.width, window.height);
  const height = Math.max(
    DETAIL_HERO_MIN_HEIGHT,
    Math.round((width * 9) / 16) + insets.top,
  );
  // The dot stays with the value before it: a line never starts with one.
  const metaLine = meta.filter(Boolean).map(unbroken).join("\u00a0· ");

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
          colors={FADE_COLORS}
          locations={fadeLocations(insets.top, height)}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <View
        collapsable={false}
        pointerEvents='none'
        onLayout={onTitleLayout}
        style={[styles.handover, { top: Math.round(height * PICTURE_END) }]}
      />
      <View style={styles.identity}>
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
  handover: { position: "absolute", left: 0, right: 0, bottom: 0 },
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
