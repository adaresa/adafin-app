import { Ionicons } from "@expo/vector-icons";
import { useNetInfo } from "@react-native-community/netinfo";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/adafin/constants";
import {
  type Chapter,
  type ChapterStatus,
  chapterStatus,
  filterChapters,
} from "@/adafin/manhwa/api/chapters";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { ChapterDownloadButton } from "@/adafin/manhwa/downloads/DownloadControls";
import { offlineChapters } from "@/adafin/manhwa/downloads/downloadIndex";
import {
  isChapterRead,
  offlineSeries,
  removeDownloads,
} from "@/adafin/manhwa/downloads/downloads";
import { unreadChapters } from "@/adafin/manhwa/downloads/selection";
import { useDownloadActions } from "@/adafin/manhwa/downloads/useDownloadActions";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/adafin/manhwa/downloads/useDownloads";
import { queuedProgress } from "@/adafin/manhwa/progress/progressSync";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { Colors } from "@/constants/Colors";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import { CoverImage } from "./CoverImage";
import { manhwaReaderHref } from "./navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "./queries";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { manhwaStyles, Neutral } from "./styles";

const HORIZONTAL_PADDING = 16;
const COVER_WIDTH = 120;
const DESCRIPTION_LINES = 4;

const styles = StyleSheet.create({
  rowOuter: { flexDirection: "row", alignItems: "center" },
  trailing: { paddingRight: HORIZONTAL_PADDING - 10 },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: HORIZONTAL_PADDING,
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: Neutral.n800,
  },
  offlineText: { flex: 1, fontSize: 14, color: Neutral.n300 },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: HORIZONTAL_PADDING,
  },
  heroRow: { flexDirection: "row", gap: 16 },
  heroText: { flex: 1, justifyContent: "flex-end" },
  title: { fontSize: 20, fontWeight: "700" },
  meta: { fontSize: 14, color: Neutral.n400, marginTop: 4 },
  progress: { fontSize: 14, color: Neutral.n300, marginTop: 8 },
  release: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 4,
    color: Colors.primaryLightRGB,
  },
  primary: { marginTop: 20 },
  description: {
    fontSize: 14,
    lineHeight: 20,
    color: Neutral.n300,
    marginTop: 20,
  },
  chaptersHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 32,
    marginBottom: 8,
    paddingHorizontal: HORIZONTAL_PADDING,
  },
  count: { fontSize: 14, color: Neutral.n400 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: Neutral.n800,
    marginBottom: 8,
    marginHorizontal: HORIZONTAL_PADDING,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, color: "white", paddingVertical: 10, marginLeft: 8 },
  loading: { paddingVertical: 48, alignItems: "center" },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Neutral.n700,
    marginLeft: HORIZONTAL_PADDING,
  },
});

const KNOWN_STATUSES = ["ongoing", "ended", "completed", "hiatus", "abandoned"];

const useStatusLabel = () => {
  const { t } = useTranslation();
  return (status: string): string | undefined => {
    const key = status.toLowerCase();
    if (!key || key === "unknown") return undefined;
    return KNOWN_STATUSES.includes(key)
      ? t(`adafin.manhwa.status.${key}`)
      : status.charAt(0) + status.slice(1).toLowerCase();
  };
};

const STATUS_COLORS: Record<ChapterStatus, string> = {
  read: Neutral.n500,
  in_progress: Neutral.n300,
  new: Colors.primaryLightRGB,
  unread: Neutral.n400,
};

const ChapterRow: React.FC<{
  chapter: Chapter;
  status: ChapterStatus;
  onPress: () => void;
  onLongPress?: () => void;
  /** The download control, beside the row rather than inside its button. */
  trailing?: React.ReactNode;
}> = ({ chapter, status, onPress, onLongPress, trailing }) => {
  const { t } = useTranslation();
  const label = t("adafin.manhwa.chapter_number", { number: chapter.number });
  const statusLabel = t(`adafin.manhwa.chapter_status.${status}`);
  return (
    <View style={styles.rowOuter}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityRole='button'
        accessibilityLabel={`${label}, ${statusLabel}`}
        style={({ pressed }) => [
          styles.row,
          trailing ? { paddingRight: 8 } : null,
          { backgroundColor: pressed ? Neutral.pressed : "transparent" },
        ]}
      >
        <Text
          style={{
            fontSize: 16,
            color: status === "read" ? Neutral.n400 : "white",
          }}
        >
          {label}
        </Text>
        <Text
          style={{
            fontSize: 14,
            color: STATUS_COLORS[status],
            fontWeight: status === "new" ? "600" : "400",
          }}
        >
          {statusLabel}
        </Text>
      </Pressable>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
};

const Hero: React.FC<{
  series: LibrarySeries;
  firstChapter?: Chapter;
  onOpen: (bookId: string, page?: number) => void;
  /** Built from downloads: counts what is on the device, not the server. */
  offline?: boolean;
}> = ({ series, firstChapter, onOpen, offline }) => {
  const { t } = useTranslation();
  const statusLabel = useStatusLabel();
  const [expanded, setExpanded] = useState(false);
  const meta = [
    series.author,
    statusLabel(series.status),
    series.genres.slice(0, 3).join(", "),
  ].filter(Boolean);
  const released = series.newChapters;
  const resume = series.resume;
  const resuming = Boolean(resume && series.lastReadAt);
  const target = resume
    ? { bookId: resume.bookId, page: resuming ? resume.page : undefined }
    : firstChapter
      ? { bookId: firstChapter.id }
      : undefined;

  return (
    <View style={{ paddingHorizontal: HORIZONTAL_PADDING }}>
      <View style={styles.heroRow}>
        <View style={{ width: COVER_WIDTH }}>
          <CoverImage uri={series.coverUrl} title={series.title} />
        </View>
        <View style={styles.heroText}>
          <Text
            style={styles.title}
            accessibilityRole='header'
            numberOfLines={4}
          >
            {series.title}
          </Text>
          {meta.length > 0 ? (
            <Text style={styles.meta} numberOfLines={3}>
              {meta.join(" · ")}
            </Text>
          ) : null}
          <Text style={styles.progress}>
            {offline
              ? t("adafin.downloads.downloaded_count", {
                  count: series.chapters,
                })
              : series.progressUnavailable
                ? t("adafin.manhwa.progress_unavailable")
                : t("adafin.manhwa.chapters_read", {
                    read: series.read,
                    count: series.chapters,
                  })}
          </Text>
          {released.length > 0 ? (
            <Text style={styles.release}>
              {released.length === 1
                ? t("adafin.manhwa.release_single", { number: released[0] })
                : t("adafin.manhwa.release_multiple", {
                    count: released.length,
                    numbers: released.join(", "),
                  })}
            </Text>
          ) : null}
        </View>
      </View>
      {target ? (
        <View style={styles.primary}>
          <Button
            color='purple'
            onPress={() => onOpen(target.bookId, target.page)}
            iconLeft={<Ionicons name='book' size={18} color='white' />}
          >
            {resuming && resume
              ? t("adafin.manhwa.resume_chapter", { number: resume.number })
              : t("adafin.manhwa.start_reading")}
          </Button>
        </View>
      ) : null}
      {series.description ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          accessibilityRole='button'
          accessibilityHint={t("adafin.manhwa.description_hint")}
        >
          <Text
            style={styles.description}
            numberOfLines={expanded ? undefined : DESCRIPTION_LINES}
          >
            {series.description}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

/** A series' detail page and chapter list (app-v1-spec §2.4). */
export const SeriesDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { seriesId } = useLocalSearchParams<{ seriesId: string }>();
  const navigation = useNavigation();
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId);
  const [query, setQuery] = useState("");
  const records = useDownloadRecords();
  const offline = useManhwaOffline(access);
  const network = useNetInfo();
  const actions = useDownloadActions();

  // Offline, the page is built from this series' downloaded chapters.
  const offlineList = useMemo(
    () => (offline && seriesId ? offlineChapters(records, seriesId) : []),
    [offline, records, seriesId],
  );
  const series =
    library.data?.find((entry) => entry.id === seriesId) ??
    (offline && seriesId ? offlineSeries(records, seriesId) : undefined);
  const chapterList = offline ? offlineList : chapters.data;

  const visibleChapters = useMemo(
    () => filterChapters(chapterList ?? [], query),
    [chapterList, query],
  );

  const open = (bookId: string, page?: number) => {
    if (seriesId) router.push(manhwaReaderHref(seriesId, bookId, page));
  };

  const seriesRef = series
    ? { id: series.id, title: series.title, coverUrl: series.coverUrl }
    : undefined;
  const loadedChapters = !offline ? chapters.data : undefined;

  // The bulk download menu (§2.4), once the chapter list is there.
  useLayoutEffect(() => {
    if (!seriesRef || !loadedChapters || loadedChapters.length === 0) {
      navigation.setOptions({ headerRight: undefined });
      return;
    }
    const isRead = (chapter: Chapter) => {
      const queued = queuedProgress(chapter.id);
      return queued
        ? queued.position >= queued.pagesCount
        : chapter.progress?.completed === true;
    };
    const menu = () => {
      const items: { label: string; run: () => void; destructive?: boolean }[] =
        [
          {
            label: t("adafin.downloads.download_next", {
              number: MANHWA_DOWNLOAD_NEXT_COUNT,
            }),
            run: () =>
              void actions.downloadMany(
                seriesRef,
                unreadChapters(loadedChapters, isRead, {
                  limit: MANHWA_DOWNLOAD_NEXT_COUNT,
                }),
              ),
          },
          {
            label: t("adafin.downloads.download_all_unread"),
            run: () =>
              void actions.downloadMany(
                seriesRef,
                unreadChapters(loadedChapters, isRead),
              ),
          },
          {
            label: t("adafin.downloads.download_all"),
            run: () => void actions.downloadMany(seriesRef, loadedChapters),
          },
          {
            label: t("adafin.downloads.remove_read"),
            destructive: true,
            run: () => {
              const read = new Set(
                loadedChapters.filter(isRead).map((chapter) => chapter.id),
              );
              void removeDownloads(
                (record) =>
                  record.seriesId === seriesRef.id &&
                  (read.has(record.bookId) ||
                    isChapterRead(record, queuedProgress(record.bookId))),
              );
            },
          },
        ];
      const options = [
        ...items.map((item) => item.label),
        t("adafin.downloads.cancel"),
      ];
      showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex: options.length - 1,
          destructiveButtonIndex: items.findIndex((item) => item.destructive),
        },
        (index) => {
          if (index !== undefined && index < items.length) items[index].run();
        },
      );
    };
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={menu}
          accessibilityRole='button'
          accessibilityLabel={t("adafin.reader.download_options")}
          style={styles.headerButton}
        >
          {actions.estimating ? (
            <Loader />
          ) : (
            <Ionicons
              name='arrow-down-circle-outline'
              size={26}
              color='white'
            />
          )}
        </Pressable>
      ),
    });
  }, [
    navigation,
    seriesRef?.id,
    seriesRef?.title,
    seriesRef?.coverUrl,
    loadedChapters,
    actions.estimating,
    t,
  ]);

  if (!offline && access.state !== "ready" && access.state !== "connecting") {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <AccessStateView
          access={access}
          onRetry={() => void session?.exchange()}
        />
      </ScrollView>
    );
  }
  if (!series) {
    if (offline) {
      return (
        <ScrollView
          contentInsetAdjustmentBehavior='automatic'
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <AccessStateView
            access={{ state: "unavailable" }}
            onRetry={() => void session?.exchange()}
          />
        </ScrollView>
      );
    }
    if (library.isError) {
      return (
        <ScrollView
          contentInsetAdjustmentBehavior='automatic'
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <RequestErrorView
            error={library.error}
            onRetry={() => library.refetch()}
            busy={library.isFetching}
          />
        </ScrollView>
      );
    }
    if (library.isPending || access.state === "connecting") {
      return (
        <View style={manhwaStyles.centered}>
          <Loader />
        </View>
      );
    }
    return (
      <StateView
        icon='help-circle-outline'
        title={t("adafin.manhwa.title_gone")}
      />
    );
  }

  const listHeader = (
    <View>
      <Hero
        series={series}
        firstChapter={chapterList?.[0]}
        onOpen={open}
        offline={offline}
      />
      <View style={styles.chaptersHeader}>
        <Text
          style={[manhwaStyles.sectionTitle, { marginBottom: 0 }]}
          accessibilityRole='header'
        >
          {t("adafin.manhwa.chapters")}
        </Text>
        {chapterList ? (
          <Text style={styles.count}>{chapterList.length}</Text>
        ) : null}
      </View>
      {offline ? (
        <View style={styles.offlineBanner}>
          <Ionicons name='cloud-offline-outline' size={18} color='#d4d4d4' />
          <Text style={styles.offlineText}>
            {network.isConnected === false
              ? t("adafin.downloads.offline_banner")
              : t("adafin.downloads.unavailable_banner")}
          </Text>
        </View>
      ) : null}
      {chapterList && chapterList.length > 0 ? (
        <View style={styles.search}>
          <Ionicons name='search' size={16} color='#a3a3a3' />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("adafin.manhwa.chapter_search_placeholder")}
            placeholderTextColor='#737373'
            keyboardType='numbers-and-punctuation'
            autoCorrect={false}
            autoCapitalize='none'
            clearButtonMode='while-editing'
            returnKeyType='search'
            style={styles.searchInput}
            accessibilityLabel={t("adafin.manhwa.chapter_search_placeholder")}
          />
        </View>
      ) : null}
    </View>
  );

  const listEmpty = offline ? (
    <StateView
      icon='document-text-outline'
      title={t("adafin.downloads.offline_none_title")}
      message={t("adafin.downloads.offline_none_message")}
    />
  ) : chapters.isPending ? (
    <View style={styles.loading}>
      <Loader />
    </View>
  ) : chapters.isError ? (
    <RequestErrorView
      error={chapters.error}
      onRetry={() => chapters.refetch()}
      busy={chapters.isFetching}
    />
  ) : (
    <StateView
      icon='document-text-outline'
      title={
        (chapters.data?.length ?? 0) === 0
          ? t("adafin.manhwa.no_chapters")
          : t("adafin.manhwa.no_chapter_results")
      }
    />
  );

  return (
    <FlatList
      data={visibleChapters}
      keyExtractor={(chapter) => chapter.id}
      contentInsetAdjustmentBehavior='automatic'
      keyboardDismissMode='on-drag'
      keyboardShouldPersistTaps='handled'
      ListHeaderComponent={listHeader}
      ListEmptyComponent={listEmpty}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      contentContainerStyle={{
        paddingTop: 8,
        paddingBottom: insets.bottom + 100,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      refreshControl={
        <RefreshControl
          refreshing={
            (chapters.isRefetching || library.isRefetching) &&
            !chapters.isLoading
          }
          onRefresh={() => {
            void library.refetch();
            void chapters.refetch();
          }}
          tintColor='white'
        />
      }
      renderItem={({ item }) => (
        <ChapterRow
          chapter={item}
          status={chapterStatus(item, series.newChapters)}
          onPress={() => open(item.id)}
          onLongPress={
            seriesRef ? () => actions.chapterMenu(seriesRef, item) : undefined
          }
          trailing={
            seriesRef ? (
              <ChapterDownloadButton
                series={seriesRef}
                chapter={item}
                onPress={actions.chapterMenu}
              />
            ) : null
          }
        />
      )}
    />
  );
};
