import { Ionicons } from "@expo/vector-icons";
import { useNetInfo } from "@react-native-community/netinfo";
import { useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  continueReading,
  filterByTitle,
  type LibrarySeries,
} from "@/adafin/manhwa/api/library";
import { seriesDownloads } from "@/adafin/manhwa/downloads/downloadIndex";
import { offlineSeries } from "@/adafin/manhwa/downloads/downloads";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/adafin/manhwa/downloads/useDownloads";
import { AccountButton } from "@/adafin/shell/AccountButton";
import {
  HEADER_ICON_SIZE,
  HeaderButton,
  HeaderButtonGroup,
} from "@/components/common/HeaderButton";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import useRouter from "@/hooks/useAppRouter";
import {
  manhwaDownloadsHref,
  manhwaReaderHref,
  manhwaSeriesHref,
} from "./navigation";
import { useManhwaContext, useManhwaLibrary } from "./queries";
import { ContinueCard, SeriesCard } from "./SeriesCards";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { manhwaStyles, Neutral } from "./styles";

const styles = StyleSheet.create({
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: Neutral.n800,
  },
  offlineText: { flex: 1, fontSize: 14, color: Neutral.n300 },
});

const GAP = 12;
const SECTION_GAP = 24;
const HORIZONTAL_PADDING = 16;
/** From this window width the grid has three columns instead of two. */
const WIDE_WINDOW = 600;

/** The Manhwa tab's home: Continue Reading and the library grid (§2.3). */
export const ManhwaLibraryScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { session, access } = useManhwaContext();
  const library = useManhwaLibrary();
  const [query, setQuery] = useState("");
  const [retrying, setRetrying] = useState(false);
  const records = useDownloadRecords();
  const offline = useManhwaOffline(access);
  const network = useNetInfo();

  const downloadedBySeries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of seriesDownloads(records)) {
      counts.set(entry.seriesId, entry.downloaded);
    }
    return counts;
  }, [records]);
  // Offline, the library is the series with chapters on this device.
  const offlineLibrary = useMemo(
    () =>
      offline
        ? seriesDownloads(records)
            .filter((entry) => entry.downloaded > 0)
            .map((entry) => offlineSeries(records, entry.seriesId))
            .filter((entry): entry is LibrarySeries => entry !== undefined)
        : [],
    [offline, records],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      // The chapter downloads, then the account sheet's avatar (M8).
      headerRight: () => (
        <HeaderButtonGroup>
          <HeaderButton
            onPress={() => router.push(manhwaDownloadsHref)}
            accessibilityRole='button'
            accessibilityLabel={t("adafin.downloads.open")}
          >
            <Ionicons
              name='download-outline'
              size={HEADER_ICON_SIZE}
              color='white'
            />
          </HeaderButton>
          <AccountButton />
        </HeaderButtonGroup>
      ),
      headerSearchBarOptions: {
        placeholder: t("adafin.manhwa.search_placeholder"),
        onChangeText: (event: { nativeEvent: { text: string } }) =>
          setQuery(event.nativeEvent.text),
        hideWhenScrolling: false,
        autoCapitalize: "none",
        textColor: "#fff",
        hintTextColor: "#fff",
        headerIconColor: "#fff",
      },
    });
  }, [navigation, router, t]);

  const retryAccess = useCallback(async () => {
    if (!session) return;
    setRetrying(true);
    try {
      await session.exchange();
    } finally {
      setRetrying(false);
    }
  }, [session]);

  const columns = windowWidth >= WIDE_WINDOW ? 3 : 2;
  const contentWidth =
    windowWidth - insets.left - insets.right - HORIZONTAL_PADDING * 2;
  // Each cell gets its width from here: sized by its cover instead, a cell
  // grew to the image's own width, wider than the screen.
  const cellWidth = Math.floor((contentWidth - GAP * (columns - 1)) / columns);
  const continueWidth = Math.min(
    140,
    (contentWidth - GAP * 2) / (columns + 0.5),
  );

  const all = offline ? offlineLibrary : (library.data ?? []);
  const visible = useMemo(() => filterByTitle(all, query), [all, query]);
  const resumable = useMemo(
    () => (offline ? [] : continueReading(visible)),
    [offline, visible],
  );

  const openSeries = useCallback(
    (series: LibrarySeries) => router.push(manhwaSeriesHref(series.id)),
    [router],
  );
  const openResume = useCallback(
    (series: LibrarySeries) => {
      if (!series.resume) return openSeries(series);
      router.push(
        manhwaReaderHref(series.id, series.resume.bookId, series.resume.page),
      );
    },
    [router, openSeries],
  );

  if (access.state === "connecting" && !offline) {
    return (
      <View style={manhwaStyles.centered}>
        <Loader />
      </View>
    );
  }
  if (offline && offlineLibrary.length === 0) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <AccessStateView
          access={{ state: "unavailable" }}
          onRetry={retryAccess}
          busy={retrying}
        />
      </ScrollView>
    );
  }
  if (access.state !== "ready" && !offline) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior='automatic'
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <AccessStateView
          access={access}
          onRetry={retryAccess}
          busy={retrying}
        />
      </ScrollView>
    );
  }
  if (library.isPending && !offline) {
    return (
      <View style={manhwaStyles.centered}>
        <Loader />
      </View>
    );
  }
  if (library.isError && !library.data && !offline) {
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

  const header = (
    <View>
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
      {resumable.length > 0 ? (
        <View style={{ marginBottom: SECTION_GAP }}>
          <Text
            style={[
              manhwaStyles.sectionTitle,
              { paddingHorizontal: HORIZONTAL_PADDING },
            ]}
            accessibilityRole='header'
          >
            {t("adafin.manhwa.continue_reading")}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: HORIZONTAL_PADDING,
              gap: GAP,
            }}
          >
            {resumable.map((series) => (
              <ContinueCard
                key={series.id}
                series={series}
                width={continueWidth}
                onPress={() => openResume(series)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {visible.length > 0 ? (
        <Text
          style={[
            manhwaStyles.sectionTitle,
            { paddingHorizontal: HORIZONTAL_PADDING },
          ]}
          accessibilityRole='header'
        >
          {t("adafin.manhwa.library")}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      key={columns}
      data={visible}
      numColumns={columns}
      keyExtractor={(series) => series.id}
      contentInsetAdjustmentBehavior='automatic'
      keyboardDismissMode='on-drag'
      ListHeaderComponent={header}
      ListEmptyComponent={
        <StateView
          icon='library-outline'
          title={
            all.length === 0
              ? t("adafin.manhwa.library_empty")
              : t("adafin.manhwa.no_search_results")
          }
        />
      }
      columnWrapperStyle={{
        gap: GAP,
        paddingHorizontal: HORIZONTAL_PADDING,
      }}
      ItemSeparatorComponent={() => <View style={{ height: GAP * 1.5 }} />}
      contentContainerStyle={{
        paddingTop: Platform.OS === "android" ? 16 : 8,
        paddingBottom: insets.bottom + 100,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      refreshControl={
        <RefreshControl
          refreshing={library.isRefetching && !library.isLoading}
          onRefresh={() => void (offline ? retryAccess() : library.refetch())}
          tintColor='white'
        />
      }
      renderItem={({ item }) => (
        <SeriesCard
          series={item}
          width={cellWidth}
          onPress={() => openSeries(item)}
          downloaded={downloadedBySeries.get(item.id) ?? 0}
          offline={offline}
        />
      )}
    />
  );
};
