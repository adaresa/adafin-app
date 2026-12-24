import { Stack } from "expo-router";
import { type ReactElement, type ReactNode, useCallback } from "react";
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
import {
  EmptyState,
  type EmptyStateProps,
} from "@/design/components/EmptyState";
import { Entrance, useFirstLoad } from "@/design/components/Entrance";
import { PosterCard } from "@/design/components/PosterCard";
import { useTideHaptic } from "@/design/haptics";
import { entrance } from "@/design/motion";
import { hairline, layout, radii } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { CardModel } from "@/utils/media/cardModel";

// A pushed page: iOS's floating tab bar draws over it; on Android it already
// ends where the bar begins.
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

export interface TitleGridProps {
  /** The page's name, in the navigation bar. */
  name: string;
  cards: CardModel[];
  onPress: (card: CardModel) => void;
  /** The order chips, when the page has more than one order. */
  chips?: ReactElement;
  loading: boolean;
  /** The fetch failed and there is nothing to show; says so with Retry. */
  failedText?: string;
  refreshing: boolean;
  onRefresh: () => void;
  /** Instead of "Nothing here yet". */
  empty?: Pick<EmptyStateProps, "title" | "action">;
  loadingMore?: boolean;
  /** The next titles couldn't be fetched. A browser says so; a phone asks again on the next scroll. */
  moreFailed?: boolean;
  onEndReached?: () => void;
  /** The page's request sheet. */
  children?: ReactNode;
}

/** A pushed page of titles to request: a poster grid like a library's. */
export function TitleGrid({
  name,
  cards,
  onPress,
  chips,
  loading,
  failedText,
  refreshing,
  onRefresh,
  empty,
  loadingMore,
  onEndReached,
  children,
}: TitleGridProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const grid = useGridLayout();
  const firstLoad = useFirstLoad(!loading);
  const renderItem = useCallback<ListRenderItem<CardModel>>(
    ({ item }) => (
      <Entrance when={firstLoad} step={entrance.cardStep}>
        <PosterCard card={item} width={grid.cellWidth} onPress={onPress} />
      </Entrance>
    ),
    [grid.cellWidth, firstLoad, onPress],
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTitle: name,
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
        ListHeaderComponent={chips ?? <View style={styles.top} />}
        ListEmptyComponent={
          loading ? (
            <GridSkeleton columns={grid.columns} width={grid.cellWidth} />
          ) : failedText ? (
            <EmptyState
              title={failedText}
              action={{ label: t("adafin.search.retry"), onPress: onRefresh }}
            />
          ) : (
            <EmptyState
              {...(empty ?? { title: t("adafin.search.genre_empty") })}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : undefined
        }
        columnWrapperStyle={styles.row}
        ItemSeparatorComponent={RowGap}
        contentContainerStyle={{
          paddingBottom:
            BOTTOM_CLEARANCE +
            miniBars +
            (Platform.OS === "ios" ? insets.bottom : 0),
        }}
        onEndReached={onEndReached}
        onEndReachedThreshold={1.5}
        initialNumToRender={grid.columns * 5}
        windowSize={9}
        refreshControl={
          <PullRefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tide.text2}
          />
        }
      />
      {children}
    </View>
  );
}

/** The orders a page of titles comes in, one chosen. */
export function SortChips<T extends string>({
  sorts,
  selected,
  label,
  onSelect,
  children,
}: {
  sorts: readonly T[];
  selected: T;
  label: (sort: T) => string;
  onSelect: (sort: T) => void;
  /** More chips after the orders. */
  children?: ReactNode;
}) {
  const selectHaptic = useTideHaptic("select");
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {sorts.map((value) => (
        <Chip
          key={value}
          label={label(value)}
          selected={selected === value}
          onPress={() => {
            if (value !== selected) selectHaptic();
            onSelect(value);
          }}
        />
      ))}
      {children ? <View style={styles.divider} /> : null}
      {children}
    </ScrollView>
  );
}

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
  top: { height: 8 },
  chips: {
    flexDirection: "row",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    paddingBottom: 16,
  },
  divider: {
    width: hairline.width,
    marginVertical: 6,
    marginHorizontal: 2,
    backgroundColor: hairline.color,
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
