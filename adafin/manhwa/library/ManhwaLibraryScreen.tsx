import { useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  continueReading,
  filterByTitle,
  type LibrarySeries,
} from "@/adafin/manhwa/api/library";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import useRouter from "@/hooks/useAppRouter";
import { manhwaChapterHref, manhwaSeriesHref } from "./navigation";
import { useManhwaContext, useManhwaLibrary } from "./queries";
import { ContinueCard, SeriesCard } from "./SeriesCards";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { manhwaStyles } from "./styles";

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

  useLayoutEffect(() => {
    navigation.setOptions({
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
  }, [navigation, t]);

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

  const all = library.data ?? [];
  const visible = useMemo(() => filterByTitle(all, query), [all, query]);
  const resumable = useMemo(() => continueReading(visible), [visible]);

  const openSeries = useCallback(
    (series: LibrarySeries) => router.push(manhwaSeriesHref(series.id)),
    [router],
  );
  const openResume = useCallback(
    (series: LibrarySeries) => {
      if (!series.resume) return openSeries(series);
      router.push(
        manhwaChapterHref(series.id, series.resume.bookId, series.resume.page),
      );
    },
    [router, openSeries],
  );

  if (access.state === "connecting") {
    return (
      <View style={manhwaStyles.centered}>
        <Loader />
      </View>
    );
  }
  if (access.state !== "ready") {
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
  if (library.isPending) {
    return (
      <View style={manhwaStyles.centered}>
        <Loader />
      </View>
    );
  }
  if (library.isError && !library.data) {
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
          onRefresh={() => void library.refetch()}
          tintColor='white'
        />
      }
      renderItem={({ item }) => (
        <SeriesCard
          series={item}
          width={cellWidth}
          onPress={() => openSeries(item)}
        />
      )}
    />
  );
};
