import { memo, useCallback } from "react";
import { FlatList, type ListRenderItem, StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { GENRE_TILE_HEIGHT, GENRE_TILE_WIDTH } from "@/constants/Search";
import { tide, withAlpha } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import type { GenreSliderItem } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { genreTileImageSize } from "./genres";

const GAP = layout.landscapeGap;
const keyOf = (genre: GenreSliderItem) => String(genre.id);
const Separator = () => <View style={{ width: GAP }} />;
const SKELETON_TILES = 3;

export interface GenreShelfProps {
  title: string;
  genres: GenreSliderItem[];
  first?: boolean;
  onOpen: (genre: GenreSliderItem) => void;
}

/** A row of genre tiles: a backdrop in the genre's duotone, its name over it. */
export const GenreShelf = memo(function GenreShelf({
  title,
  genres,
  first,
  onOpen,
}: GenreShelfProps) {
  const { seerrApi } = useSeerr();
  const renderItem = useCallback<ListRenderItem<GenreSliderItem>>(
    ({ item }) => (
      <GenreTile
        name={item.name}
        uri={seerrApi?.imageProxy(
          item.backdrops?.[0],
          genreTileImageSize(item.id),
        )}
        onPress={() => onOpen(item)}
      />
    ),
    [seerrApi, onOpen],
  );
  if (genres.length === 0) return null;
  return (
    <View>
      <SectionHeader title={title} first={first} />
      <FlatList
        horizontal
        data={genres}
        keyExtractor={keyOf}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={Separator}
        getItemLayout={(_, index) => ({
          length: GENRE_TILE_WIDTH + GAP,
          offset: (GENRE_TILE_WIDTH + GAP) * index,
          index,
        })}
        initialNumToRender={4}
        windowSize={5}
        decelerationRate='fast'
        snapToInterval={GENRE_TILE_WIDTH + GAP}
        snapToAlignment='start'
      />
    </View>
  );
});

function GenreTile({
  name,
  uri,
  onPress,
}: {
  name: string;
  uri?: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      style={styles.tile}
      accessibilityRole='button'
      accessibilityLabel={name}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          transition={150}
          accessible={false}
        />
      ) : null}
      <View style={styles.scrim} />
      <TideText
        variant='barTitle'
        style={styles.name}
        numberOfLines={2}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      >
        {name}
      </TideText>
    </PressableScale>
  );
}

export function GenreShelfSkeleton() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View style={styles.skeletonHeader} />
      <View style={[styles.content, styles.skeletonRow]}>
        {Array.from({ length: SKELETON_TILES }, (_, index) => (
          <View key={index} style={styles.skeletonTile} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenMargin },
  tile: {
    width: GENRE_TILE_WIDTH,
    height: GENRE_TILE_HEIGHT,
    borderRadius: radii.image,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
    overflow: "hidden",
    backgroundColor: tide.surface2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  // The duotone keeps the art bright; the name needs it a step darker.
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(tide.reader, 0.28),
  },
  name: {
    color: tide.text,
    textAlign: "center",
    textShadowColor: withAlpha(tide.reader, 0.6),
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 1 },
  },
  skeletonHeader: {
    marginTop: layout.sectionGapAbove,
    marginBottom: layout.sectionGapBelow + 4,
    marginLeft: layout.screenMargin,
    width: 140,
    height: 18,
    borderRadius: 4,
    backgroundColor: tide.surface,
  },
  skeletonRow: { flexDirection: "row", overflow: "hidden", gap: GAP },
  skeletonTile: {
    width: GENRE_TILE_WIDTH,
    height: GENRE_TILE_HEIGHT,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
});
