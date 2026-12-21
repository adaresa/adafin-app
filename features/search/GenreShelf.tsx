import { memo, useCallback } from "react";
import { FlatList, type ListRenderItem, StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { GENRE_TILE_HEIGHT, GENRE_TILE_WIDTH } from "@/constants/Search";
import { tide, withAlpha } from "@/design/colors";
import { useAdmittedSource } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import { COMPANY_LOGO_IMAGE_FILTER } from "@/features/seerr/data";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import type { CardImage } from "@/utils/media/cardModel";

const GAP = layout.landscapeGap;
const keyOf = (tile: GenreTileModel) => tile.key;
const Separator = () => <View style={{ width: GAP }} />;
const SKELETON_TILES = 3;
const COVER_POSITION = { top: "25%", left: "50%" } as const;
const NO_IMAGE = {
  aspect: GENRE_TILE_WIDTH / GENRE_TILE_HEIGHT,
  fit: "fill",
} as const;

export interface GenreTileModel {
  /** What `onOpen` gets. */
  key: string;
  name: string;
  image?: Pick<CardImage, "uri" | "headers" | "admit">;
  /** A portrait cover in its own colours, not a backdrop in a duotone. */
  cover?: boolean;
  /** A studio's or network's logo, whole; its name shows only without one. */
  logo?: boolean;
}

/** Studios or networks as tiles, their logos in white as Seerr draws them. */
export const companyTiles = (
  companies: { id: number; name: string; image: string }[],
  api: Pick<SeerrApi, "imageProxy"> | undefined,
): GenreTileModel[] =>
  companies.map(({ id, name, image }) => ({
    key: String(id),
    name,
    image: { uri: api?.imageProxy(image, COMPANY_LOGO_IMAGE_FILTER) },
    logo: true,
  }));

export interface GenreShelfProps {
  title: string;
  tiles: GenreTileModel[];
  first?: boolean;
  onOpen: (key: string) => void;
}

/** A row of genre tiles: a genre's artwork with its name over it. */
export const GenreShelf = memo(function GenreShelf({
  title,
  tiles,
  first,
  onOpen,
}: GenreShelfProps) {
  const renderItem = useCallback<ListRenderItem<GenreTileModel>>(
    ({ item }) => <GenreTile tile={item} onPress={() => onOpen(item.key)} />,
    [onOpen],
  );
  if (tiles.length === 0) return null;
  return (
    <View>
      <SectionHeader title={title} first={first} />
      <FlatList
        horizontal
        data={tiles}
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
  tile,
  onPress,
}: {
  tile: GenreTileModel;
  onPress: () => void;
}) {
  const { name, image, cover, logo } = tile;
  const { source, failed, setFailed } = useAdmittedSource({
    ...NO_IMAGE,
    ...image,
  });
  return (
    <PressableScale
      onPress={onPress}
      style={styles.tile}
      accessibilityRole='button'
      accessibilityLabel={name}
    >
      {source ? (
        <Image
          source={source}
          style={logo ? styles.logo : StyleSheet.absoluteFill}
          contentFit={logo ? "contain" : "cover"}
          onError={() => setFailed(true)}
          // A cover's faces are in its upper half, its title at the bottom.
          contentPosition={cover ? COVER_POSITION : "center"}
          cachePolicy='memory-disk'
          transition={150}
          accessible={false}
        />
      ) : null}
      {logo ? null : (
        <View style={[styles.scrim, cover && styles.coverScrim]} />
      )}
      {logo && source && !failed ? null : (
        <TideText
          variant='barTitle'
          style={styles.name}
          numberOfLines={2}
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        >
          {name}
        </TideText>
      )}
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
  logo: { width: "74%", height: "52%" },
  coverScrim: { backgroundColor: withAlpha(tide.reader, 0.45) },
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
