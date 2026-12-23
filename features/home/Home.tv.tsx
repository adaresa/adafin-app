import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  getLibraryApi,
  getShowApi,
  getSuggestionApi,
  getUserViewApi,
} from "@jellyfin/sdk/lib/utils/api";
import { type QueryFunction, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TVCardRow } from "@/components/tv/TVCardRow";
import { TVMessage } from "@/components/tv/TVMessage";
import { TV_SNAPS } from "@/constants/TVScroll";
import { UPCOMING_HOME_PAGE_SIZE } from "@/constants/Upcoming";
import { tide } from "@/design/colors";
import { InfiniteScrollingCollectionList } from "@/features/home/InfiniteScrollingCollectionList.tv";
import { StreamystatsPromotedWatchlists } from "@/features/home/StreamystatsPromotedWatchlists.tv";
import { StreamystatsRecommendations } from "@/features/home/StreamystatsRecommendations.tv";
import { TVHeroCarousel, TVHeroSkeleton } from "@/features/home/TVHeroCarousel";
import {
  TVHomeBackdrop,
  type TVHomeBackdropRef,
} from "@/features/home/TVHomeBackdrop";
import { useHomeInitialFocus } from "@/features/home/useHomeInitialFocus";
import { useTVHomeHero } from "@/features/home/useTVHomeHero";
import { useTVHomeScroll } from "@/features/home/useTVHomeScroll";
import { completeShows, wholeShows } from "@/features/home/wholeShows";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useRefreshLibraryOnFocus } from "@/hooks/useRefreshLibraryOnFocus";
import { useRemapHiddenLibraries } from "@/hooks/useRemapHiddenLibraries";
import { fetchUpcomingEpisodes } from "@/hooks/useUpcomingEpisodes";
import {
  apiAtom,
  cacheVersionAtom,
  userAtom,
} from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { fetchCustomHomeSection } from "@/utils/customHomeSection";
import { scaleSize } from "@/utils/scaleSize";
import { updateTVDiscovery } from "@/utils/tvDiscovery/sync";

const TOP_PADDING = scaleSize(100);
const SECTION_GAP = scaleSize(36);
/** Under the last row: at the end, the last two rows of posters fill the screen, both whole. */
const LAST_ROW_SPACE = scaleSize(72);
/** Some of them turn out to be the same show. */
const RECENTLY_ADDED_LIMIT = 20;

type InfiniteScrollingCollectionListSection = {
  type: "InfiniteScrollingCollectionList";
  title?: string;
  queryKey: (string | undefined | null)[];
  queryFn: QueryFunction<BaseItemDto[], any, number>;
  orientation?: "horizontal" | "vertical";
  pageSize?: number;
  parentId?: string;
  collectionType?: BaseItemDto["CollectionType"];
  drawn?: boolean;
};

type Section = InfiniteScrollingCollectionListSection;

export const Home = () => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const cacheVersion = useAtomValue(cacheVersionAtom);
  // Only the first content of a sign-in takes the focus: a cache clear rebuilds
  // the content (keyed on cacheVersion) and the new first card would ask again.
  const firstCacheVersion = useRef(cacheVersion);
  const takesInitialFocus =
    useHomeInitialFocus(api?.accessToken) &&
    cacheVersion === firstCacheVersion.current;
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { scrollRef, onScroll } = useTVHomeScroll();
  const {
    isConnected,
    serverConnected,
    loading: retryLoading,
    retryCheck,
  } = useNetworkStatus();

  // Fallback for the LibraryChanged WebSocket event.
  useRefreshLibraryOnFocus();

  const {
    data,
    isError: e1,
    isLoading: l1,
  } = useQuery({
    queryKey: ["home", "userViews", user?.Id],
    queryFn: async () => {
      if (!api || !user?.Id) {
        return null;
      }

      const response = await getUserViewApi(api).getUserViews({
        userId: user.Id,
      });

      return response.data.Items || null;
    },
    enabled: !!api && !!user?.Id,
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
  });
  useRemapHiddenLibraries(data, user?.Id);

  const {
    hero,
    newForYou,
    loading: heroPending,
    incomplete: heroIncomplete,
    play,
    open,
    openMenu,
  } = useTVHomeHero();
  const heroItems = useMemo(() => hero.map(({ item }) => item), [hero]);

  useEffect(() => {
    // Not known is not empty: the TV would forget what the viewer took off its row.
    if (heroPending || heroIncomplete) return;
    updateTVDiscovery({
      api,
      sections: [
        {
          title: t("home.continue_and_next_up"),
          items: heroItems,
        },
      ],
      useEpisodeImages: settings?.useEpisodeImagesForNextUp,
    });
  }, [
    api,
    heroItems,
    heroPending,
    heroIncomplete,
    t,
    settings?.useEpisodeImagesForNextUp,
  ]);

  const userViews = useMemo(
    () => data?.filter((l) => !settings?.hiddenLibraries?.includes(l.Id!)),
    [data, settings?.hiddenLibraries],
  );

  const collections = useMemo(() => {
    const allow = ["movies", "tvshows"];
    return (
      userViews?.filter(
        (c) => c.CollectionType && allow.includes(c.CollectionType),
      ) || []
    );
  }, [userViews]);

  const createCollectionConfig = useCallback(
    (
      title: string,
      queryKey: string[],
      includeItemTypes: BaseItemKind[],
      parentId: string | undefined,
      collectionType: BaseItemDto["CollectionType"],
      pageSize = 10,
    ): InfiniteScrollingCollectionListSection => ({
      title,
      queryKey,
      queryFn: async ({ pageParam = 0 }) => {
        if (!api) return [];
        const allData =
          (
            await getLibraryApi(api).getLatestMedia({
              userId: user?.Id,
              limit: RECENTLY_ADDED_LIMIT,
              fields: ["PrimaryImageAspectRatio"],
              imageTypeLimit: 1,
              enableImageTypes: ["Primary", "Backdrop", "Thumb"],
              includeItemTypes,
              parentId,
            })
          ).data || [];

        return completeShows(
          api,
          user?.Id,
          wholeShows(allData).slice(pageParam, pageParam + pageSize),
        );
      },
      type: "InfiniteScrollingCollectionList",
      pageSize,
      parentId,
      collectionType,
    }),
    [api, user?.Id],
  );

  const defaultSections = useMemo(() => {
    if (!api || !user?.Id) return [];

    const latestMediaViews = collections.map((c) => {
      const includeItemTypes: BaseItemKind[] =
        c.CollectionType === "tvshows" || c.CollectionType === "movies"
          ? []
          : ["Movie"];
      const title = t("home.recently_added_in", { libraryName: c.Name });
      const queryKey: string[] = [
        "home",
        `recentlyAddedIn${c.CollectionType}`,
        user.Id!,
        c.Id!,
      ];
      return createCollectionConfig(
        title || "",
        queryKey,
        includeItemTypes,
        c.Id,
        c.CollectionType,
        10,
      );
    });

    const sortByRecentActivity = (items: BaseItemDto[]): BaseItemDto[] => {
      return items.sort((a, b) => {
        const dateA = a.UserData?.LastPlayedDate || a.DateCreated || "";
        const dateB = b.UserData?.LastPlayedDate || b.DateCreated || "";
        return new Date(dateB).getTime() - new Date(dateA).getTime();
      });
    };

    const deduplicateById = (items: BaseItemDto[]): BaseItemDto[] => {
      const seen = new Set<string>();
      return items.filter((item) => {
        if (!item.Id || seen.has(item.Id)) return false;
        seen.add(item.Id);
        return true;
      });
    };

    const firstSections: Section[] = settings.mergeNextUpAndContinueWatching
      ? [
          {
            title: t("home.continue_and_next_up"),
            queryKey: ["home", "continueAndNextUp"],
            queryFn: async ({ pageParam = 0 }) => {
              const [resumeResponse, nextUpResponse] = await Promise.all([
                getLibraryApi(api).getResumeItems({
                  userId: user.Id,
                  enableImageTypes: ["Primary", "Backdrop", "Thumb"],
                  includeItemTypes: ["Movie", "Episode"],
                  startIndex: 0,
                  limit: 20,
                }),
                getShowApi(api).getNextUp({
                  userId: user?.Id,
                  startIndex: 0,
                  limit: 20,
                  enableImageTypes: ["Primary", "Backdrop", "Thumb"],
                  enableResumable: false,
                }),
              ]);

              const resumeItems = resumeResponse.data.Items || [];
              const nextUpItems = nextUpResponse.data.Items || [];

              const combined = [...resumeItems, ...nextUpItems];
              const sorted = sortByRecentActivity(combined);
              const deduplicated = deduplicateById(sorted);

              return deduplicated.slice(pageParam, pageParam + 10);
            },
            type: "InfiniteScrollingCollectionList",
            orientation: "horizontal",
            pageSize: 10,
          },
        ]
      : [
          {
            title: t("home.continue_watching"),
            queryKey: ["home", "resumeItems"],
            queryFn: async ({ pageParam = 0 }) =>
              (
                await getLibraryApi(api).getResumeItems({
                  userId: user.Id,
                  enableImageTypes: ["Primary", "Backdrop", "Thumb"],
                  includeItemTypes: ["Movie", "Episode"],
                  startIndex: pageParam,
                  limit: 10,
                })
              ).data.Items || [],
            type: "InfiniteScrollingCollectionList",
            orientation: "horizontal",
            pageSize: 10,
          },
          {
            title: t("home.next_up"),
            queryKey: ["home", "nextUp-all"],
            queryFn: async ({ pageParam = 0 }) =>
              (
                await getShowApi(api).getNextUp({
                  userId: user?.Id,
                  startIndex: pageParam,
                  limit: 10,
                  enableImageTypes: ["Primary", "Backdrop", "Thumb"],
                  enableResumable: false,
                })
              ).data.Items || [],
            type: "InfiniteScrollingCollectionList",
            orientation: "horizontal",
            pageSize: 10,
          },
        ];

    // After Continue watching and Next up: the hero stands in for those two,
    // and the rows it replaces are dropped by position.
    const upcomingSections: Section[] = settings.showUpcomingOnHome
      ? [
          {
            title: t("upcoming.title"),
            queryKey: ["home", "upcoming", user.Id],
            queryFn: ({ pageParam = 0 }) =>
              fetchUpcomingEpisodes(api, {
                userId: user.Id!,
                startIndex: pageParam,
                limit: UPCOMING_HOME_PAGE_SIZE,
              }),
            type: "InfiniteScrollingCollectionList",
            orientation: "horizontal",
            pageSize: UPCOMING_HOME_PAGE_SIZE,
          },
        ]
      : [];

    const ss: Section[] = [
      ...firstSections,
      ...upcomingSections,
      ...latestMediaViews,
      ...(!settings?.streamyStatsMovieRecommendations
        ? [
            {
              title: t("home.suggested_movies"),
              // Not under "home": its refreshes would draw the row anew.
              queryKey: ["suggestedMovies", user?.Id],
              queryFn: async ({ pageParam = 0 }: { pageParam?: number }) =>
                (
                  await getSuggestionApi(api).getSuggestions({
                    userId: user?.Id,
                    startIndex: pageParam,
                    limit: 10,
                    mediaType: ["Video"],
                    type: ["Movie"],
                  })
                ).data.Items || [],
              type: "InfiniteScrollingCollectionList" as const,
              orientation: "vertical" as const,
              pageSize: 10,
              drawn: true,
            },
          ]
        : []),
    ];
    return ss;
  }, [
    api,
    user?.Id,
    collections,
    t,
    createCollectionConfig,
    settings?.streamyStatsMovieRecommendations,
    settings.mergeNextUpAndContinueWatching,
    settings.showUpcomingOnHome,
  ]);

  const customSections = useMemo(() => {
    if (!api || !user?.Id || !settings?.home?.sections) return [];
    const ss: Section[] = [];
    settings.home.sections.forEach((section, index) => {
      const id = section.title || `section-${index}`;
      const pageSize = 10;
      ss.push({
        title: t(`${id}`),
        queryKey: ["home", "custom", String(index), section.title ?? null],
        queryFn: ({ pageParam = 0 }) =>
          fetchCustomHomeSection(api, {
            section,
            index,
            userId: user?.Id,
            pageParam,
            pageSize,
          }),
        type: "InfiniteScrollingCollectionList",
        orientation: section?.orientation || "vertical",
        pageSize,
      });
    });
    return ss;
  }, [api, user?.Id, settings?.home?.sections, t]);

  const sections = settings?.home?.sections ? customSections : defaultSections;

  const showHero = useMemo(() => {
    return hero.length > 0 && settings.showHeroCarousel;
  }, [hero, settings.showHeroCarousel]);

  // Its place is kept while it loads, so the rows under it don't move.
  const waitsForHero = !showHero && settings.showHeroCarousel && heroPending;
  const heroPlace = showHero || waitsForHero;

  // Settled once the hero has answered, so a hero that turns up later can't
  // ask for the focus again while the user is on the tab bar.
  const initialFocusOwner = useRef<"hero" | "rows" | null>(null);
  if (
    initialFocusOwner.current === null &&
    (!settings.showHeroCarousel || !heroPending)
  ) {
    initialFocusOwner.current = showHero ? "hero" : "rows";
  }
  const heroTakesInitialFocus =
    takesInitialFocus && initialFocusOwner.current === "hero";
  const rowsTakeInitialFocus =
    takesInitialFocus && initialFocusOwner.current === "rows";

  const renderedSections = useMemo(() => {
    if (!heroPlace) return sections;
    const sectionsToSkip = settings.mergeNextUpAndContinueWatching ? 1 : 2;
    return sections.slice(sectionsToSkip);
  }, [sections, heroPlace, settings.mergeNextUpAndContinueWatching]);

  // The backdrop holds the focused item, so a focus move re-renders only it.
  const isBackdropVisible = Boolean(!heroPlace && settings.showHomeBackdrop);
  const backdropRef = useRef<TVHomeBackdropRef>(null);
  const handleItemFocus = useCallback((item: BaseItemDto) => {
    backdropRef.current?.handleItemFocus(item);
  }, []);
  const onItemFocus = isBackdropVisible ? handleItemFocus : undefined;

  if (!isConnected || serverConnected !== true) {
    let title = "";
    let subtitle = "";

    if (!isConnected) {
      title = t("home.no_internet");
      subtitle = t("home.no_internet_message");
    } else if (serverConnected === null) {
      title = t("home.checking_server_connection");
      subtitle = t("home.checking_server_connection_message");
    } else if (!serverConnected) {
      title = t("home.server_unreachable");
      subtitle = t("home.server_unreachable_message");
    }
    return (
      <TVMessage
        title={title}
        message={subtitle}
        busy={retryLoading || (isConnected && serverConnected === null)}
        action={{
          label: t("home.retry"),
          icon: "restart",
          onPress: () => void retryCheck(),
        }}
      />
    );
  }

  if (e1)
    return (
      <TVMessage title={t("home.oops")} message={t("home.error_message")} />
    );

  if (l1) {
    return (
      <View style={styles.page}>
        <TVHeroSkeleton />
      </View>
    );
  }

  return (
    <View key={cacheVersion} style={styles.page}>
      {isBackdropVisible && <TVHomeBackdrop ref={backdropRef} />}

      <ScrollView
        {...TV_SNAPS}
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={32}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: heroPlace ? 0 : insets.top + TOP_PADDING,
          paddingBottom: insets.bottom + LAST_ROW_SPACE,
        }}
      >
        {showHero ? (
          <TVHeroCarousel
            entries={hero}
            onPress={play}
            onLongPress={openMenu}
            takesInitialFocus={heroTakesInitialFocus}
          />
        ) : waitsForHero ? (
          <TVHeroSkeleton />
        ) : null}

        <View
          style={{
            gap: SECTION_GAP,
            paddingTop: heroPlace ? SECTION_GAP : 0,
          }}
        >
          {showHero && !settings.home?.sections ? (
            <TVCardRow
              title={t("adafin.home.new_for_you")}
              cards={newForYou}
              onPress={open}
            />
          ) : null}
          {renderedSections.map((section, index) => {
            const hasSuggestedMovies =
              !settings?.streamyStatsMovieRecommendations &&
              !settings?.home?.sections;
            const displayedSectionsLength = renderedSections.length;
            const streamystatsIndex =
              displayedSectionsLength - 1 - (hasSuggestedMovies ? 1 : 0);
            const hasStreamystatsContent =
              settings.streamyStatsMovieRecommendations ||
              settings.streamyStatsSeriesRecommendations ||
              settings.streamyStatsPromotedWatchlists;
            const streamystatsSections =
              index === streamystatsIndex && hasStreamystatsContent ? (
                <View key='streamystats-sections' style={{ gap: SECTION_GAP }}>
                  {settings.streamyStatsMovieRecommendations && (
                    <StreamystatsRecommendations
                      title={t(
                        "home.settings.plugins.streamystats.recommended_movies",
                      )}
                      type='Movie'
                      onItemFocus={onItemFocus}
                    />
                  )}
                  {settings.streamyStatsSeriesRecommendations && (
                    <StreamystatsRecommendations
                      title={t(
                        "home.settings.plugins.streamystats.recommended_series",
                      )}
                      type='Series'
                      onItemFocus={onItemFocus}
                    />
                  )}
                  {settings.streamyStatsPromotedWatchlists && (
                    <StreamystatsPromotedWatchlists onItemFocus={onItemFocus} />
                  )}
                </View>
              ) : null;

            if (section.type === "InfiniteScrollingCollectionList") {
              const isFirstSection =
                rowsTakeInitialFocus && index === 0 && !showHero;
              return (
                <View key={index} style={{ gap: SECTION_GAP }}>
                  <InfiniteScrollingCollectionList
                    title={section.title}
                    queryKey={section.queryKey}
                    queryFn={section.queryFn}
                    orientation={section.orientation}
                    displayShowName={true}
                    hideIfEmpty
                    pageSize={section.pageSize}
                    isFirstSection={isFirstSection}
                    onItemFocus={onItemFocus}
                    parentId={section.parentId}
                    collectionType={section.collectionType}
                    drawn={section.drawn}
                  />
                  {streamystatsSections}
                </View>
              );
            }
            return null;
          })}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
