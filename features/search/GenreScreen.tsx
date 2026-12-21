import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  type ListRenderItem,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { Entrance, useFirstLoad } from "@/design/components/Entrance";
import { PosterCard } from "@/design/components/PosterCard";
import { useTideHaptic } from "@/design/haptics";
import { entrance } from "@/design/motion";
import { layout, radii } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrDiscoverTitles } from "@/features/seerr/useSeerrDiscoverTitles";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { CardModel } from "@/utils/media/cardModel";
import { fromSeerr } from "@/utils/media/fromSeerr";
import {
  GENRE_SORTS,
  type GenreSort,
  genreMediaOf,
  genreQuery,
  genreSliderType,
} from "./genres";
import type { SeerrTitle } from "./model";
import { titleRequestState } from "./requestStatus";
import { targetOf } from "./resultRows";
import { useRequestSheet } from "./useRequestSheet";

// A pushed page: iOS's floating tab bar draws over it; on Android it already
// ends where the bar begins.
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

const SORT_LABEL: Record<GenreSort, string> = {
  popular: "adafin.search.genre_sort.popular",
  top_rated: "adafin.search.genre_sort.top_rated",
  newest: "adafin.search.genre_sort.newest",
};

/**
 * One genre's films or shows from Seerr, as a poster grid in the order
 * chosen. A tap opens the request sheet, which also says when it's in the
 * library already.
 */
export function GenreScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const selectHaptic = useTideHaptic("select");
  const { seerrApi } = useSeerr();
  const grid = useGridLayout();
  const { open: openSheet, sheet } = useRequestSheet();
  const params = useLocalSearchParams<{
    genreId: string;
    name?: string;
    type?: string;
  }>();
  const genreId = params.genreId ?? "";
  const media = genreMediaOf(params.type);
  const [sort, setSort] = useState<GenreSort>("popular");
  // Today's date only changes the query once a day.
  const query = useMemo(
    () => genreQuery(media, genreId, sort),
    [media, genreId, sort],
  );

  const titles = useSeerrDiscoverTitles({
    kind: "genre",
    type: genreSliderType(media),
    id: genreId,
    params: query,
  });

  const { cards, byKey } = useMemo(() => {
    const map = new Map<string, SeerrTitle>();
    const list = titles.titles.map((entry) => {
      const card = fromSeerr(entry, {
        t,
        api: seerrApi,
        subtitle: statusLine(t, entry),
      });
      map.set(card.id, entry);
      return card;
    });
    return { cards: list, byKey: map };
  }, [titles.titles, t, seerrApi]);

  const firstLoad = useFirstLoad(!titles.isLoading);
  const onPress = useCallback(
    (card: CardModel) => {
      const entry = byKey.get(card.id);
      if (entry) openSheet(targetOf(entry));
    },
    [byKey, openSheet],
  );
  const renderItem = useCallback<ListRenderItem<CardModel>>(
    ({ item }) => (
      <Entrance when={firstLoad} step={entrance.cardStep}>
        <PosterCard card={item} width={grid.cellWidth} onPress={onPress} />
      </Entrance>
    ),
    [grid.cellWidth, firstLoad, onPress],
  );

  const chips = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {GENRE_SORTS.map((value) => (
        <Chip
          key={value}
          label={t(SORT_LABEL[value])}
          selected={sort === value}
          onPress={() => {
            if (value !== sort) selectHaptic();
            setSort(value);
          }}
        />
      ))}
    </ScrollView>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTitle: params.name ?? "",
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
        }}
      />
      <FlatList
        key={grid.columns}
        data={cards}
        numColumns={grid.columns}
        keyExtractor={(card) => card.id}
        renderItem={renderItem}
        contentInsetAdjustmentBehavior='automatic'
        ListHeaderComponent={chips}
        ListEmptyComponent={
          titles.isLoading ? (
            <GridSkeleton columns={grid.columns} width={grid.cellWidth} />
          ) : titles.failed ? (
            <EmptyState
              title={t("adafin.search.genre_failed")}
              action={{
                label: t("adafin.search.retry"),
                onPress: () => void titles.refetch(),
              }}
            />
          ) : (
            <EmptyState title={t("adafin.search.genre_empty")} />
          )
        }
        ListFooterComponent={
          titles.loadingMore ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : undefined
        }
        columnWrapperStyle={styles.row}
        ItemSeparatorComponent={RowGap}
        contentContainerStyle={{
          paddingBottom:
            Platform.OS === "ios"
              ? insets.bottom + BOTTOM_CLEARANCE
              : BOTTOM_CLEARANCE,
        }}
        onEndReached={titles.loadMore}
        onEndReachedThreshold={1.5}
        initialNumToRender={grid.columns * 5}
        windowSize={9}
        refreshControl={
          <PullRefreshControl
            refreshing={titles.refreshing}
            onRefresh={() => void titles.refetch()}
            tintColor={tide.text2}
          />
        }
      />
      {sheet}
    </View>
  );
}

// The title's request status in place of its year, as Discover's shelves do.
const statusLine = (
  t: ReturnType<typeof useTranslation>["t"],
  title: SeerrTitle,
): string | undefined => {
  const state = titleRequestState(title.mediaInfo);
  return state === "none" ? undefined : t(`adafin.search.status.${state}`);
};

function GridSkeleton({ columns, width }: { columns: number; width: number }) {
  return (
    <View
      style={styles.skeleton}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: columns * 3 }, (_, index) => (
        <View
          key={index}
          style={[styles.block, { width, height: (width * 3) / 2 }]}
        />
      ))}
    </View>
  );
}

function RowGap() {
  return <View style={styles.rowGap} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  chips: {
    flexDirection: "row",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    paddingBottom: 16,
  },
  row: { gap: layout.cardGap, paddingHorizontal: layout.screenMargin },
  rowGap: { height: 18 },
  skeleton: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: layout.cardGap,
    paddingHorizontal: layout.screenMargin,
  },
  block: { borderRadius: radii.image, backgroundColor: tide.surface },
  spinner: { marginVertical: 24 },
});
