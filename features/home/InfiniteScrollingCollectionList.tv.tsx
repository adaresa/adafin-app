import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  type QueryFunction,
  type QueryKey,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { useSegments } from "expo-router";
import React, { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVRowTitle } from "@/components/tv/TVCardRow";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { aspect, radii } from "@/design/space";
import { recentlyAddedSeeAllParams } from "@/features/watch/library/seeAll";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useSettings } from "@/utils/atoms/settings";
import { scaleSize } from "@/utils/scaleSize";

interface Props extends ViewProps {
  title?: string | null;
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  queryKey: QueryKey;
  queryFn: QueryFunction<BaseItemDto[], QueryKey, number>;
  displayShowName?: boolean;
  hideIfEmpty?: boolean;
  pageSize?: number;
  onPressSeeAll?: () => void;
  enabled?: boolean;
  isFirstSection?: boolean;
  onItemFocus?: (item: BaseItemDto) => void;
  parentId?: string;
  collectionType?: BaseItemDto["CollectionType"];
  /** The server draws these anew each time: kept, or they change under the remote. */
  drawn?: boolean;
}

const TVSeeAllCard: React.FC<{
  onPress: () => void;
  width: number;
  aspectRatio: number;
  disabled?: boolean;
}> = ({ onPress, width, aspectRatio, disabled }) => {
  const { t } = useTranslation();

  return (
    <TVArtworkButton
      width={width}
      aspectRatio={aspectRatio}
      onPress={onPress}
      disabled={disabled}
    >
      <View style={styles.seeAll}>
        <TideIcon name='grid' size={scaleSize(44)} color={tide.text2} />
        <TVText variant='caption' style={styles.strong}>
          {t("common.seeAll")}
        </TVText>
      </View>
    </TVArtworkButton>
  );
};

const InfiniteScrollingCollectionListComponent: React.FC<Props> = ({
  title,
  orientation = "vertical",
  disabled = false,
  queryFn,
  queryKey,
  displayShowName,
  hideIfEmpty = false,
  pageSize = 10,
  enabled = true,
  isFirstSection = false,
  onItemFocus,
  parentId,
  collectionType,
  drawn = false,
  ...props
}) => {
  const posterSizes = useScaledTVPosterSizes();
  const sizes = useScaledTVSizes();
  const ITEM_GAP = sizes.gaps.item;
  const effectivePageSize = Math.max(1, pageSize);
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const segments = useSegments();
  const from = (segments as string[])[2] || "(home)";

  const flatListRef = useRef<FlatList<BaseItemDto>>(null);

  const handleItemFocus = useCallback(
    (item: BaseItemDto) => {
      onItemFocus?.(item);
    },
    [onItemFocus],
  );

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: queryKey,
      queryFn: ({ pageParam = 0, ...context }) =>
        queryFn({ ...context, queryKey, pageParam }),
      getNextPageParam: (lastPage, allPages) => {
        if (lastPage.length < effectivePageSize) {
          return undefined;
        }
        return allPages.reduce((acc, page) => acc + page.length, 0);
      },
      initialPageParam: 0,
      staleTime: drawn ? 60 * 60 * 1000 : 60 * 1000,
      refetchInterval: drawn ? false : 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      enabled,
    });

  const { t } = useTranslation();
  const { settings } = useSettings();

  const allItems = useMemo(() => {
    const items = data?.pages.flat() ?? [];
    const seen = new Set<string>();
    const deduped: BaseItemDto[] = [];

    for (const item of items) {
      const id = item.Id;
      if (!id) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      deduped.push(item);
    }

    return deduped;
  }, [data]);

  const itemWidth =
    orientation === "horizontal" ? posterSizes.episode : posterSizes.poster;
  const aspectRatio =
    orientation === "horizontal" ? aspect.landscape : aspect.poster;

  const handleItemPress = useCallback(
    (item: BaseItemDto) => {
      const navigation = getItemNavigation(item, from);
      router.push(navigation as any);
    },
    [from, router],
  );

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleSeeAllPress = useCallback(() => {
    if (!parentId) return;
    // `fromSeeAll` makes the library page collapse the libraries stack (so the
    // native tab can't pop it) and send Back to the library list.
    router.push({
      pathname: "/[libraryId]",
      params: {
        libraryId: parentId,
        ...recentlyAddedSeeAllParams(collectionType),
        fromSeeAll: "true",
      },
    } as any);
  }, [router, parentId, collectionType]);

  const preferEpisodeImage = settings?.useEpisodeImagesForNextUp;

  const renderItem = useCallback(
    ({ item, index }: { item: BaseItemDto; index: number }) => {
      const isFirstItem = isFirstSection && index === 0;

      return (
        <View style={{ marginRight: ITEM_GAP }}>
          <TVPosterCard
            item={item}
            orientation={orientation}
            onPress={handleItemPress}
            onLongPress={showItemActions}
            hasTVPreferredFocus={isFirstItem}
            onFocus={handleItemFocus}
            width={itemWidth}
            preferEpisodeImage={preferEpisodeImage}
            displayShowName={displayShowName}
          />
        </View>
      );
    },
    [
      orientation,
      isFirstSection,
      itemWidth,
      handleItemPress,
      showItemActions,
      handleItemFocus,
      ITEM_GAP,
      preferEpisodeImage,
      displayShowName,
    ],
  );

  if (hideIfEmpty === true && allItems.length === 0 && !isLoading) return null;
  if (disabled || !title) return null;

  return (
    <View {...TV_SNAP_ROW} style={{ overflow: "visible" }} {...props}>
      <TVRowTitle>{title}</TVRowTitle>

      {isLoading === false && allItems.length === 0 && (
        <TVText color='text2' style={{ marginLeft: sizes.padding.horizontal }}>
          {t("home.no_items")}
        </TVText>
      )}

      {isLoading ? (
        <View
          style={{
            flexDirection: "row",
            gap: ITEM_GAP,
            paddingLeft: sizes.padding.horizontal,
            paddingRight: sizes.padding.horizontal,
            paddingVertical: sizes.gaps.small,
            overflow: "hidden",
          }}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <View key={i} style={{ width: itemWidth }}>
              <View style={[styles.block, { aspectRatio }]} />
              <View style={styles.line} />
            </View>
          ))}
        </View>
      ) : (
        <TVFocusRow>
          <FlatList
            ref={flatListRef}
            horizontal
            data={allItems}
            keyExtractor={(item) => item.Id!}
            renderItem={renderItem}
            showsHorizontalScrollIndicator={false}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.5}
            initialNumToRender={4}
            maxToRenderPerBatch={2}
            windowSize={3}
            removeClippedSubviews={false}
            // Holds the place of someone further along; at the start, new titles show.
            maintainVisibleContentPosition={{
              minIndexForVisible: 0,
              autoscrollToTopThreshold: itemWidth,
            }}
            style={{ overflow: "visible" }}
            contentContainerStyle={{
              paddingVertical: sizes.gaps.small,
              paddingLeft: sizes.padding.horizontal,
              paddingRight: sizes.padding.horizontal,
            }}
            ListFooterComponent={
              // No fixed width: a fixed one clipped the "See All" card at the edge.
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                }}
              >
                {isFetchingNextPage && (
                  <View
                    style={{
                      marginLeft: itemWidth / 2,
                      marginRight: ITEM_GAP,
                      justifyContent: "center",
                      height: itemWidth / aspectRatio,
                    }}
                  >
                    <ActivityIndicator size='small' color={tide.text2} />
                  </View>
                )}
                {parentId && allItems.length > 0 && (
                  <TVSeeAllCard
                    onPress={handleSeeAllPress}
                    width={itemWidth}
                    aspectRatio={aspectRatio}
                    disabled={disabled}
                  />
                )}
              </View>
            }
          />
        </TVFocusRow>
      )}
    </View>
  );
};

export const InfiniteScrollingCollectionList = React.memo(
  InfiniteScrollingCollectionListComponent,
);

const styles = StyleSheet.create({
  seeAll: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(12),
  },
  strong: { fontWeight: "600" },
  block: { borderRadius: radii.image, backgroundColor: tide.surface },
  line: {
    marginTop: scaleSize(18),
    width: "70%",
    height: scaleSize(22),
    borderRadius: scaleSize(6),
    backgroundColor: tide.surface,
  },
});
