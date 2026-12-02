import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/adafin/design/colors";
import { EmptyState } from "@/adafin/design/components/EmptyState";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";
import useRouter from "@/hooks/useAppRouter";
import { useSeerr } from "@/hooks/useSeerr";
import type { MediaRequest } from "@/utils/seerr/types";
import { RequestRow } from "./RequestRow";
import { ResultSeparator } from "./ResultRow";
import { useRequestSheet } from "./useRequestSheet";
import { useMyRequests } from "./useSearchData";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

/**
 * Your requests (design brief §2, mockup A): every film and show this user
 * asked Seerr for, newest first, with where each stands. Reached from
 * Search and from the account sheet. A tap opens the request sheet, which
 * opens the title in the library once it is there.
 */
export function RequestsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { seerrApi } = useSeerr();
  const { open: openSheet, sheet } = useRequestSheet();
  const requests = useMyRequests(true);
  const [refreshing, setRefreshing] = useState(false);

  const rows = useMemo(
    () =>
      (requests.data?.pages ?? []).flatMap(
        (page) => page?.results ?? [],
      ) as MediaRequest[],
    [requests.data],
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await requests.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  if (!seerrApi) {
    return (
      <View style={styles.center}>
        <EmptyState
          title={t("adafin.search.requests_unavailable_title")}
          message={t("adafin.search.requests_unavailable_message")}
        />
      </View>
    );
  }

  return (
    <>
      <FlatList
        style={styles.screen}
        data={rows}
        keyExtractor={(request) => String(request.id)}
        renderItem={({ item }) => (
          <RequestRow request={item} onOpen={openSheet} />
        )}
        ItemSeparatorComponent={ResultSeparator}
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={[
          styles.content,
          rows.length === 0 && styles.grow,
        ]}
        refreshControl={
          <RefreshControl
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
          rows.length > 0 ? (
            <TideText variant='caption' color='text3' style={styles.caption}>
              {t("adafin.search.requests_caption")}
            </TideText>
          ) : undefined
        }
        ListEmptyComponent={
          requests.isPending ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : requests.isError ? (
            <EmptyState
              title={t("adafin.search.requests_failed")}
              action={{
                label: t("adafin.search.retry"),
                onPress: () => requests.refetch(),
              }}
            />
          ) : (
            <EmptyState
              title={t("adafin.search.requests_empty_title")}
              message={t("adafin.search.requests_empty_message")}
              action={{
                label: t("adafin.search.find_something"),
                onPress: () => router.back(),
              }}
            />
          )
        }
        ListFooterComponent={
          requests.isFetchingNextPage ? (
            <ActivityIndicator style={styles.spinner} color={tide.text2} />
          ) : undefined
        }
      />
      {sheet}
    </>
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
  grow: { flexGrow: 1, justifyContent: "center" },
  caption: {
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 8,
  },
  spinner: { marginVertical: 24 },
});
