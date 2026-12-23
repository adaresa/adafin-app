import { LinearGradient } from "expo-linear-gradient";
import { useAtomValue } from "jotai";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { TVFadingBackdrop } from "@/components/tv/TVFadingBackdrop";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVMediaCard } from "@/components/tv/TVMediaCard";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAP_TOP } from "@/constants/TVScroll";
import { TV_BACKDROP_DEBOUNCE_MS, useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { CardModel } from "@/utils/media/cardModel";
import { scaleSize } from "@/utils/scaleSize";
import { useTVHeroFocus } from "./useTVHeroFocus";
import type { TVHeroEntry } from "./useTVHomeHero";

/** Leaves the next row's name and the tops of its posters on screen. */
export const TV_HERO_HEIGHT = scaleSize(880);
const SKELETON_CARDS = 5;

interface TVHeroCarouselProps {
  entries: TVHeroEntry[];
  onPress: (card: CardModel) => void;
  onLongPress: (card: CardModel) => void;
  /** Whether the first card asks for the initial focus (Home's first mount). */
  takesInitialFocus?: boolean;
}

/** What to continue, large: the focused card's picture, name and place over the row. */
export const TVHeroCarousel = memo(function TVHeroCarousel({
  entries,
  onPress,
  onLongPress,
  takesInitialFocus = true,
}: TVHeroCarouselProps) {
  const api = useAtomValue(apiAtom);
  const sizes = useScaledTVSizes();
  const typography = useScaledTVTypography();
  const { width } = useWindowDimensions();
  const [activeId, setActiveId] = useState<string | undefined>();
  const active = entries.find(({ card }) => card.id === activeId) ?? entries[0];

  // The text follows the focus at once, the picture once it rests.
  const [pictured, setPictured] = useState(active?.item);
  const item = active?.item;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => setPictured(item), TV_BACKDROP_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [item]);

  const url = pictured
    ? getItemImageUrl(api, pictured, "backdrop", {
        width,
        height: TV_HERO_HEIGHT,
      })
    : null;

  const ids = useMemo(() => entries.map(({ card }) => card.id), [entries]);
  const { refSetterOf, onCardFocus, onCardBlur, onCardPlay } = useTVHeroFocus(
    ids,
    takesInitialFocus,
  );
  const handleFocus = useCallback(
    (card: CardModel) => {
      setActiveId(card.id);
      onCardFocus(card.id);
    },
    [onCardFocus],
  );
  const handleBlur = useCallback(
    (card: CardModel) => onCardBlur(card.id),
    [onCardBlur],
  );
  const handlePress = useCallback(
    (card: CardModel) => {
      onCardPlay(card.id);
      onPress(card);
    },
    [onCardPlay, onPress],
  );

  const renderItem = useCallback(
    ({ item: entry, index }: { item: TVHeroEntry; index: number }) => (
      <TVMediaCard
        card={entry.card}
        shape='wide'
        width={sizes.posters.episode}
        plays
        showText={false}
        hasTVPreferredFocus={takesInitialFocus && index === 0}
        refSetter={refSetterOf(entry.card.id)}
        onPress={handlePress}
        onLongPress={onLongPress}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    ),
    [
      sizes.posters.episode,
      takesInitialFocus,
      refSetterOf,
      handlePress,
      onLongPress,
      handleFocus,
      handleBlur,
    ],
  );

  if (!active) return null;

  return (
    <View {...TV_SNAP_TOP} style={styles.hero}>
      <View style={StyleSheet.absoluteFill} pointerEvents='none'>
        <TVFadingBackdrop url={url ?? null} basePath={api?.basePath} />
        <HeroScrim />
      </View>
      <View style={[styles.text, { marginLeft: sizes.padding.horizontal }]}>
        <TVText variant='caption' color='accentText' style={styles.eyebrow}>
          {active.eyebrow}
        </TVText>
        <TVText variant='display' numberOfLines={2}>
          {active.card.title}
        </TVText>
        {active.meta ? (
          <TVText color='textBody' numberOfLines={1} tabular>
            {active.meta}
          </TVText>
        ) : null}
        {active.overview ? (
          <TVText
            color='text2'
            numberOfLines={2}
            style={{ lineHeight: Math.round(typography.body * 1.4) }}
          >
            {active.overview}
          </TVText>
        ) : null}
      </View>
      <TVFocusRow>
        <FlatList
          horizontal
          data={entries}
          keyExtractor={keyOf}
          renderItem={renderItem}
          showsHorizontalScrollIndicator={false}
          style={styles.row}
          contentContainerStyle={{
            paddingHorizontal: sizes.padding.horizontal,
            paddingVertical: sizes.gaps.small,
            gap: sizes.gaps.item,
          }}
          removeClippedSubviews={false}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={3}
        />
      </TVFocusRow>
    </View>
  );
});

const keyOf = ({ card }: TVHeroEntry) => card.id;

/** Dark where the text stands and under the tabs, and down into the page. */
function HeroScrim() {
  return (
    <>
      <LinearGradient
        colors={[
          withAlpha(tide.bg, 0.86),
          withAlpha(tide.bg, 0.5),
          withAlpha(tide.bg, 0),
        ]}
        style={styles.topScrim}
      />
      <LinearGradient
        colors={[
          withAlpha(tide.bg, 0.86),
          withAlpha(tide.bg, 0.6),
          withAlpha(tide.bg, 0),
        ]}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.sideScrim}
      />
      <LinearGradient
        colors={[withAlpha(tide.bg, 0), withAlpha(tide.bg, 0.8), tide.bg]}
        locations={[0, 0.6, 1]}
        style={styles.bottomScrim}
      />
    </>
  );
}

/** The hero's own layout while its feed loads. */
export function TVHeroSkeleton() {
  const sizes = useScaledTVSizes();
  return (
    <View
      style={styles.hero}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View style={[styles.text, { marginLeft: sizes.padding.horizontal }]}>
        <View style={[styles.line, { width: scaleSize(220) }]} />
        <View style={styles.titleLine} />
        <View style={[styles.line, { width: scaleSize(420) }]} />
      </View>
      <View
        style={[
          styles.row,
          styles.skeletonRow,
          {
            paddingHorizontal: sizes.padding.horizontal,
            paddingVertical: sizes.gaps.small,
            gap: sizes.gaps.item,
          },
        ]}
      >
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <View
            key={index}
            style={[styles.skeletonCard, { width: sizes.posters.episode }]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { height: TV_HERO_HEIGHT, justifyContent: "flex-end" },
  text: { width: scaleSize(980), gap: scaleSize(12) },
  eyebrow: { fontWeight: "600" },
  row: { flexGrow: 0, marginTop: scaleSize(28), overflow: "visible" },
  topScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: scaleSize(280),
  },
  sideScrim: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "75%",
  },
  bottomScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "60%",
  },
  line: {
    height: scaleSize(26),
    borderRadius: scaleSize(8),
    backgroundColor: tide.surface2,
  },
  titleLine: {
    width: scaleSize(620),
    height: scaleSize(64),
    borderRadius: scaleSize(12),
    backgroundColor: tide.surface2,
  },
  skeletonRow: { flexDirection: "row", overflow: "hidden" },
  skeletonCard: {
    aspectRatio: 16 / 9,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
});
