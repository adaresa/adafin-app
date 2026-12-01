import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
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
import {
  type Chapter,
  type ChapterStatus,
  chapterStatus,
  filterChapters,
} from "@/adafin/manhwa/api/chapters";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { Colors } from "@/constants/Colors";
import useRouter from "@/hooks/useAppRouter";
import { CoverImage } from "./CoverImage";
import { manhwaChapterHref } from "./navigation";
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
  row: {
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
}> = ({ chapter, status, onPress }) => {
  const { t } = useTranslation();
  const label = t("adafin.manhwa.chapter_number", { number: chapter.number });
  const statusLabel = t(`adafin.manhwa.chapter_status.${status}`);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={`${label}, ${statusLabel}`}
      style={({ pressed }) => [
        styles.row,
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
  );
};

const Hero: React.FC<{
  series: LibrarySeries;
  firstChapter?: Chapter;
  onOpen: (bookId: string, page?: number) => void;
}> = ({ series, firstChapter, onOpen }) => {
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
            {series.progressUnavailable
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
  const { session, access } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId);
  const [query, setQuery] = useState("");

  const series = library.data?.find((entry) => entry.id === seriesId);

  const visibleChapters = useMemo(
    () => filterChapters(chapters.data ?? [], query),
    [chapters.data, query],
  );

  const open = (bookId: string, page?: number) => {
    if (seriesId) router.push(manhwaChapterHref(seriesId, bookId, page));
  };

  if (access.state !== "ready" && access.state !== "connecting") {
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
      <Hero series={series} firstChapter={chapters.data?.[0]} onOpen={open} />
      <View style={styles.chaptersHeader}>
        <Text
          style={[manhwaStyles.sectionTitle, { marginBottom: 0 }]}
          accessibilityRole='header'
        >
          {t("adafin.manhwa.chapters")}
        </Text>
        {chapters.data ? (
          <Text style={styles.count}>{chapters.data.length}</Text>
        ) : null}
      </View>
      {chapters.data && chapters.data.length > 0 ? (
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

  const listEmpty = chapters.isPending ? (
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
        />
      )}
    />
  );
};
