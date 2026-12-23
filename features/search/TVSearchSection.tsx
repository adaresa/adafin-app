import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { FC } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { TVRowTitle } from "@/components/tv/TVCardRow";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPersonCard } from "@/components/tv/TVPersonCard";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TV_SNAP_ROW_UNDER_FIELD } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { TVMusicCard } from "./TVMusicCard";

const MUSIC = new Set(["MusicArtist", "MusicAlbum", "Audio", "Playlist"]);

/**
 * One kind of result. It never takes the focus by itself: that would pull the
 * remote out of the search field on every letter.
 */
export const TVSearchSection: FC<{
  title: string;
  items: BaseItemDto[];
  orientation?: "horizontal" | "vertical";
  onItemPress: (item: BaseItemDto) => void;
  onItemLongPress?: (item: BaseItemDto) => void;
  imageUrlGetter?: (item: BaseItemDto) => string | undefined;
}> = ({
  title,
  items,
  orientation = "vertical",
  onItemPress,
  onItemLongPress,
  imageUrlGetter,
}) => {
  const { posters, padding, gaps } = useScaledTVSizes();
  if (!items?.length) return null;
  return (
    <View {...TV_SNAP_ROW_UNDER_FIELD}>
      <TVRowTitle>{title}</TVRowTitle>
      <TVFocusRow>
        <FlatList
          horizontal
          data={items}
          keyExtractor={(item) => item.Id!}
          renderItem={({ item }) =>
            MUSIC.has(item.Type ?? "") ? (
              <TVMusicCard
                item={item}
                uri={imageUrlGetter?.(item)}
                width={posters.poster}
                onPress={() => onItemPress(item)}
                onLongPress={
                  onItemLongPress ? () => onItemLongPress(item) : undefined
                }
              />
            ) : item.Type === "Person" ? (
              <TVPersonCard
                name={item.Name ?? ""}
                imageUrl={imageUrlGetter?.(item)}
                onPress={() => onItemPress(item)}
              />
            ) : (
              <TVPosterCard
                item={item}
                orientation={orientation}
                width={
                  orientation === "horizontal"
                    ? posters.landscape
                    : posters.poster
                }
                onPress={onItemPress}
                onLongPress={onItemLongPress}
              />
            )
          }
          showsHorizontalScrollIndicator={false}
          initialNumToRender={8}
          windowSize={5}
          removeClippedSubviews={false}
          style={styles.list}
          contentContainerStyle={{
            paddingHorizontal: padding.horizontal,
            paddingVertical: gaps.small,
            gap: gaps.item,
          }}
        />
      </TVFocusRow>
    </View>
  );
};

const styles = StyleSheet.create({ list: { overflow: "visible" } });
