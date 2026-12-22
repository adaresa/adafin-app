import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { FlashList } from "@shopify/flash-list";
import { type ReactElement, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PullRefreshControl } from "@/modules/pull-refresh";
import { useMusicBottomPadding } from "./useMusicBottomPadding";

/** Pull to refresh for a music page: the spinner stays until the server answered. */
export function useMusicRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return (
    <PullRefreshControl
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void refetch().finally(() => setRefreshing(false));
      }}
      tintColor={tide.text2}
    />
  );
}

export interface MusicPagedListProps {
  items: BaseItemDto[];
  renderItem: (item: BaseItemDto, index: number) => ReactElement;
  columns?: number;
  header?: ReactElement;
  refetch: () => Promise<unknown>;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
}

/** One of the library's lists (albums, artists, playlists), loading more as it scrolls. */
export function MusicPagedList({
  items,
  renderItem,
  columns = 1,
  header,
  refetch,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: MusicPagedListProps) {
  const paddingBottom = useMusicBottomPadding();
  const refreshControl = useMusicRefresh(refetch);
  return (
    <View style={styles.page}>
      <FlashList
        // The number of columns cannot change on a list that is up.
        key={columns}
        data={items}
        numColumns={columns}
        // Rows bring their own space; a grid's covers would touch the tabs.
        contentContainerStyle={{
          paddingTop: columns > 1 ? 10 : 0,
          paddingBottom,
        }}
        // Kept in place, a new playlist lands out of sight above the first row.
        maintainVisibleContentPosition={{ disabled: true }}
        refreshControl={refreshControl}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => renderItem(item, index)}
        keyExtractor={(item) => item.Id!}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  spinner: { marginVertical: 24 },
});
