import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { FlatList, View, type ViewProps } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { TVRowTitle } from "@/components/tv/TVCardRow";
import { TVFocusablePoster } from "@/components/tv/TVFocusablePoster";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";

const SCALE_PADDING = scaleSize(20);

interface TVSearchSectionProps extends ViewProps {
  title: string;
  items: BaseItemDto[];
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  isFirstSection?: boolean;
  onItemPress: (item: BaseItemDto) => void;
  onItemLongPress?: (item: BaseItemDto) => void;
  imageUrlGetter?: (item: BaseItemDto) => string | undefined;
  /** Override the horizontal edge padding (defaults to the scaled TV padding). */
  horizontalPadding?: number;
}

export const TVSearchSection: React.FC<TVSearchSectionProps> = ({
  title,
  items,
  orientation = "vertical",
  disabled = false,
  isFirstSection = false,
  onItemPress,
  onItemLongPress,
  imageUrlGetter,
  horizontalPadding,
  ...props
}) => {
  const typography = useScaledTVTypography();
  const posterSizes = useScaledTVPosterSizes();
  const sizes = useScaledTVSizes();
  const ITEM_GAP = sizes.gaps.item;
  const edgePadding = horizontalPadding ?? sizes.padding.horizontal;
  const itemWidth =
    orientation === "horizontal" ? posterSizes.landscape : posterSizes.poster;

  const getItemLayout = useCallback(
    (_data: ArrayLike<BaseItemDto> | null | undefined, index: number) => ({
      length: itemWidth + ITEM_GAP,
      offset: (itemWidth + ITEM_GAP) * index,
      index,
    }),
    [itemWidth, ITEM_GAP],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: BaseItemDto; index: number }) => {
      const isFirstItem = isFirstSection && index === 0;
      const poster = (
        side: number,
        borderRadius: number,
        placeholder: React.ReactNode,
      ) => {
        const imageUrl = imageUrlGetter?.(item);
        return (
          <TVFocusablePoster
            onPress={() => onItemPress(item)}
            onLongPress={
              onItemLongPress ? () => onItemLongPress(item) : undefined
            }
            hasTVPreferredFocus={isFirstItem && !disabled}
            disabled={disabled}
          >
            <View
              style={{
                width: side,
                height: side,
                borderRadius,
                overflow: "hidden",
                backgroundColor: tide.surface,
              }}
            >
              {imageUrl ? (
                <Image
                  source={{ uri: imageUrl }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit='cover'
                />
              ) : (
                <View
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: tide.surface2,
                  }}
                >
                  {placeholder}
                </View>
              )}
            </View>
          </TVFocusablePoster>
        );
      };

      if (item.Type === "MusicArtist") {
        return (
          <View style={{ marginRight: ITEM_GAP, width: 160 }}>
            {poster(
              160,
              80,
              <TideIcon
                name='person'
                size={scaleSize(80)}
                color={tide.text3}
              />,
            )}
            <View style={{ marginTop: 12, flexDirection: "column" }}>
              <Text
                numberOfLines={2}
                style={{
                  fontSize: typography.callout,
                  color: tide.text,
                  textAlign: "center",
                }}
              >
                {item.Name}
              </Text>
            </View>
          </View>
        );
      }

      if (
        item.Type === "MusicAlbum" ||
        item.Type === "Audio" ||
        item.Type === "Playlist"
      ) {
        return (
          <View style={{ marginRight: ITEM_GAP, width: posterSizes.poster }}>
            {poster(
              posterSizes.poster,
              12,
              <TideIcon name='music' size={scaleSize(96)} color={tide.text3} />,
            )}
            <View style={{ marginTop: 12, flexDirection: "column" }}>
              <Text
                numberOfLines={2}
                style={{ fontSize: typography.callout, color: tide.text }}
              >
                {item.Name}
              </Text>
              {item.Type === "MusicAlbum" && (
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: typography.callout,
                    color: tide.text2,
                    marginTop: 2,
                  }}
                >
                  {item.AlbumArtist || item.Artists?.join(", ")}
                </Text>
              )}
              {item.Type === "Audio" && (
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: typography.callout,
                    color: tide.text2,
                    marginTop: 2,
                  }}
                >
                  {item.Artists?.join(", ") || item.AlbumArtist}
                </Text>
              )}
              {item.Type === "Playlist" && (
                <Text
                  style={{
                    fontSize: typography.callout,
                    color: tide.text2,
                    marginTop: 2,
                  }}
                >
                  {item.ChildCount} tracks
                </Text>
              )}
            </View>
          </View>
        );
      }

      return (
        <View style={{ marginRight: ITEM_GAP }}>
          <TVPosterCard
            item={item}
            orientation={orientation}
            onPress={() => onItemPress(item)}
            onLongPress={
              onItemLongPress ? () => onItemLongPress(item) : undefined
            }
            hasTVPreferredFocus={isFirstItem && !disabled}
            disabled={disabled}
            width={itemWidth}
          />
        </View>
      );
    },
    [
      orientation,
      isFirstSection,
      itemWidth,
      onItemPress,
      onItemLongPress,
      disabled,
      imageUrlGetter,
      posterSizes.poster,
      typography.callout,
      ITEM_GAP,
    ],
  );

  if (!items || items.length === 0) return null;

  return (
    <View style={{ overflow: "visible" }} {...props}>
      <TVRowTitle>{title}</TVRowTitle>

      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.Id!}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={5}
        maxToRenderPerBatch={3}
        windowSize={5}
        removeClippedSubviews={false}
        getItemLayout={getItemLayout}
        style={{ overflow: "visible" }}
        // Padding via contentContainerStyle: contentOffset applies only on mount,
        // and this FlatList is reused across searches.
        contentContainerStyle={{
          paddingHorizontal: edgePadding,
          paddingVertical: SCALE_PADDING,
        }}
      />
    </View>
  );
};
