import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { EmptyState, FeedEnd } from "@/design/components/EmptyState";
import { TideText } from "@/design/components/TideText";
import { aspect, layout, radii } from "@/design/space";
import { ManhwaRequestRow } from "@/features/manhwa/requests/ManhwaRequestRow";
import { useManhwaRequestSheet } from "@/features/manhwa/requests/ManhwaRequestSheet";
import useRouter from "@/hooks/useAppRouter";
import { PullRefreshControl } from "@/modules/pull-refresh";
import type { RequestKinds } from "./myRequests";
import { RequestRow } from "./RequestRow";
import { RESULT_ROW_IMAGE_WIDTH, ResultSeparator } from "./ResultRow";
import { searchManhwaSeriesHref } from "./routes";
import { useRequestSheet } from "./useRequestSheet";
import { useYourRequests } from "./useYourRequests";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

const SKELETON_ROWS = 6;

// The caption and empty text name what the list holds.
const CAPTION: Record<RequestKinds, string> = {
  seerr: "adafin.search.requests_caption",
  manhwa: "adafin.search.requests_caption_manhwa",
  both: "adafin.search.requests_caption_all",
};
const EMPTY_MESSAGE: Record<RequestKinds, string> = {
  seerr: "adafin.search.requests_empty_message",
  manhwa: "adafin.search.requests_empty_message_manhwa",
  both: "adafin.search.requests_empty_message_all",
};

export function RequestsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { open: openSheet, sheet } = useRequestSheet();
  const manhwaSheet = useManhwaRequestSheet();
  const requests = useYourRequests(true);
  const [refreshing, setRefreshing] = useState(false);
  const rows = requests.entries;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await requests.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  if (!requests.kinds) {
    return (
      <View style={styles.center}>
        <EmptyState
          title={t("adafin.search.requests_unavailable_title")}
          message={t("adafin.search.requests_unavailable_message")}
        />
      </View>
    );
  }
  const kinds = requests.kinds;

  return (
    <>
      <FlatList
        style={styles.screen}
        data={rows}
        keyExtractor={(entry) => entry.key}
        renderItem={({ item }) =>
          item.kind === "seerr" ? (
            <RequestRow request={item.request} onOpen={openSheet} />
          ) : (
            <ManhwaRequestRow
              request={item.request}
              onOpen={manhwaSheet.open}
              onOpenSeries={(seriesId) =>
                router.push(searchManhwaSeriesHref(seriesId))
              }
            />
          )
        }
        ItemSeparatorComponent={ResultSeparator}
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={styles.content}
        refreshControl={
          <PullRefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={tide.text2}
          />
        }
        onEndReached={() => {
          if (requests.hasNextPage && !requests.isFetchingNextPage) {
            requests.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <TideText variant='largeTitle' accessibilityRole='header'>
              {t("adafin.search.your_requests")}
            </TideText>
            {rows.length > 0 ? (
              <TideText
                variant='bodySmall'
                color='text2'
                style={styles.caption}
              >
                {t(CAPTION[kinds])}
              </TideText>
            ) : null}
            {rows.length > 0 && requests.seerrFailed ? (
              // Seerr's part is missing while manhwa's shows: say so here,
              // since the empty state that would otherwise tell is hidden.
              <View style={styles.notice} accessibilityLiveRegion='polite'>
                <TideText
                  variant='secondary'
                  color='text2'
                  style={styles.noticeText}
                >
                  {t("adafin.search.requests_seerr_failed")}
                </TideText>
                <Button
                  variant='secondary'
                  label={t("adafin.search.retry")}
                  onPress={() => requests.refetch()}
                />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          requests.pending ? (
            <RowsSkeleton />
          ) : requests.failed ? (
            <View style={styles.empty}>
              <EmptyState
                title={t("adafin.search.requests_failed")}
                action={{
                  label: t("adafin.search.retry"),
                  onPress: () => requests.refetch(),
                }}
              />
            </View>
          ) : (
            <View style={styles.empty}>
              <EmptyState
                title={t("adafin.search.requests_empty_title")}
                message={t(EMPTY_MESSAGE[kinds])}
                action={{
                  label: t("adafin.search.find_something"),
                  onPress: () => router.back(),
                }}
              />
            </View>
          )
        }
        ListFooterComponent={
          requests.isFetchingNextPage ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : rows.length > 0 && !requests.hasNextPage ? (
            // A short list says it is whole, and where the next one comes from.
            <View style={styles.end}>
              <FeedEnd label={t("adafin.search.requests_end")} />
              <Button
                variant='secondary'
                icon='search'
                label={t("adafin.search.find_something")}
                onPress={() => router.back()}
                style={styles.find}
              />
            </View>
          ) : undefined
        }
      />
      {sheet}
      {manhwaSheet.sheet}
    </>
  );
}

/** The rows to come, in their own places. */
function RowsSkeleton() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <View key={index} style={styles.skeletonRow}>
          <View style={styles.skeletonPoster} />
          <View style={styles.skeletonText}>
            <View style={[styles.skeletonLine, { width: "62%" }]} />
            <View style={[styles.skeletonLine, { width: "38%" }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  center: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: tide.bg,
  },
  content: { paddingTop: 8, paddingBottom: BOTTOM_CLEARANCE },
  header: { paddingHorizontal: layout.screenMargin, paddingBottom: 14 },
  caption: { marginTop: 6 },
  empty: { paddingTop: 72 },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 14,
  },
  noticeText: { flex: 1 },
  spinner: { marginVertical: 24 },
  end: { alignItems: "center", gap: 16 },
  find: { alignSelf: "center" },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
  },
  skeletonPoster: {
    width: RESULT_ROW_IMAGE_WIDTH,
    aspectRatio: aspect.poster,
    borderRadius: radii.imageSmall,
    backgroundColor: tide.surface,
  },
  skeletonText: { flex: 1, gap: 9 },
  skeletonLine: { height: 11, borderRadius: 6, backgroundColor: tide.surface },
});
