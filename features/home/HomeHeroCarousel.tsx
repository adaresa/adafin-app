import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi, getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import useRouter from "@/hooks/useAppRouter";
import { useHaptic } from "@/hooks/useHaptic";
import { useHeadersForUrl } from "@/hooks/useHeadersForUrl";
import {
  type HeroCarouselFilterSection,
  type HeroCarouselFilterToggleEvent,
  type HeroCarouselItem,
  type HeroCarouselItemPressEvent,
  HeroCarouselView,
  isHeroCarouselAvailable,
} from "@/modules";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import {
  type HomeHeroMediaType,
  type HomeHeroSection,
  useSettings,
} from "@/utils/atoms/settings";
import { heroCardMaxFontScale } from "@/utils/heroCardFontScale";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { runtimeTicksToMinutes } from "@/utils/time";
import { getItemNavigation } from "../../components/common/TouchableItemRouter";

// Space the native view reserves under the cards for the page dots.
const DOTS_AREA = 24;

// Per render, not at import: on iPad the width changes with rotation and Split View.
const heroMetrics = (windowWidth: number) => {
  // Matches the 36pt page margin inside the native view.
  const cardWidth = Math.max(windowWidth - 72, 1);
  const cardHeight = Math.round(Math.min(cardWidth * 1.15, 440));
  return {
    cardHeight,
    // The card is taller than 16:9 on a phone, so the request carries both sides.
    backdropWidth: cardWidth,
    backdropHeight: cardHeight,
  };
};

const HERO_LOGO_HEIGHT = 32;
const HERO_POSTER_WIDTH = 62;

const IMAGE_TYPES = ["Primary", "Backdrop", "Logo", "Thumb"] as const;

type HeroSection = HomeHeroSection;

const HERO_TARGET_COUNT = 10;

// A disabled group's share is spread over the rest by these weights, so the
// carousel keeps its length.
const GROUP_WEIGHTS: Record<HeroSection, number> = {
  continueWatching: 2,
  nextUp: 2,
  recentlyAdded: 6,
};

// Largest-remainder apportionment; ties go to the earlier entry.
const apportion = <K extends string>(
  total: number,
  weights: [K, number][],
): Record<K, number> => {
  const sum = weights.reduce((acc, [, weight]) => acc + weight, 0);
  const result = {} as Record<K, number>;
  if (sum <= 0) {
    for (const [key] of weights) result[key] = 0;
    return result;
  }

  const remainders: { key: K; remainder: number }[] = [];
  let assigned = 0;
  for (const [key, weight] of weights) {
    const exact = (total * weight) / sum;
    const floor = Math.floor(exact);
    result[key] = floor;
    assigned += floor;
    remainders.push({ key, remainder: exact - floor });
  }

  const leftover = total - assigned;
  remainders
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, Math.max(leftover, 0))
    .forEach(({ key }) => {
      result[key] += 1;
    });
  return result;
};

// Dedup eats candidates and the spares backfill short buckets.
const overFetch = (quota: number) =>
  quota <= 0 ? 0 : Math.min(quota * 2 + 4, HERO_TARGET_COUNT * 2);

const SECTION_LABEL_KEYS: Record<HeroSection, string> = {
  continueWatching: "home.continue_watching",
  nextUp: "home.next_up",
  recentlyAdded: "home.recently_added",
};

const SECTION_ICONS: Record<HeroSection, string> = {
  continueWatching: "play.fill",
  nextUp: "forward.fill",
  recentlyAdded: "sparkles",
};

type HeroEntry = { item: BaseItemDto; section: HeroSection };

const SECTION_KEY_PREFIX = "section:";
const MEDIA_KEY_PREFIX = "media:";
const VISIBILITY_KEY = "visibility:hero";

const ALL_SECTIONS: HomeHeroSection[] = [
  "continueWatching",
  "nextUp",
  "recentlyAdded",
];
const ALL_MEDIA_TYPES: HomeHeroMediaType[] = ["movie", "tv"];

const MEDIA_LABEL_KEYS: Record<HomeHeroMediaType, string> = {
  movie: "common.movies",
  tv: "home.hero.tv_shows",
};

const toggleHidden = <T extends string>(hidden: T[], value: T): T[] =>
  hidden.includes(value)
    ? hidden.filter((entry) => entry !== value)
    : [...hidden, value];

// Shared by the query and the menu's guard so the two can't drift apart.
const resolveSources = (
  hiddenSections: HomeHeroSection[],
  hiddenMediaTypes: HomeHeroMediaType[],
) => {
  const showMovies = !hiddenMediaTypes.includes("movie");
  const showTv = !hiddenMediaTypes.includes("tv");
  const showContinueWatching =
    !hiddenSections.includes("continueWatching") && (showMovies || showTv);
  // Next up is episodes only, so it disappears with the TV media type.
  const showNextUp = !hiddenSections.includes("nextUp") && showTv;
  const showRecentlyAdded =
    !hiddenSections.includes("recentlyAdded") && (showMovies || showTv);
  return {
    showMovies,
    showTv,
    showContinueWatching,
    showNextUp,
    showRecentlyAdded,
  };
};

// Both hidden-lists are judged together (Next Up dies with TV), and a state
// with no source is refused: an empty carousel takes the filter menu with it.
const hasAnySource = (
  hiddenSections: HomeHeroSection[],
  hiddenMediaTypes: HomeHeroMediaType[],
): boolean => {
  const sources = resolveSources(hiddenSections, hiddenMediaTypes);
  return (
    sources.showContinueWatching ||
    sources.showNextUp ||
    sources.showRecentlyAdded
  );
};

const isTvChild = (item: BaseItemDto) =>
  item.Type === "Episode" || item.Type === "Season";

const mediaTypeOf = (item: BaseItemDto): HomeHeroMediaType =>
  item.Type === "Movie" ? "movie" : "tv";

const buildSubtitle = (item: BaseItemDto): string | null => {
  if (item.Type === "Episode") {
    const season = item.ParentIndexNumber;
    const episode = item.IndexNumber;
    const code =
      season != null && episode != null ? `S${season}E${episode}` : null;
    if (code && item.Name) return `${code} · ${item.Name}`;
    return item.Name || code;
  }
  if (item.Type === "Season") return item.Name || null;
  return null;
};

const buildBackdropUrl = (
  api: Api,
  item: BaseItemDto,
  width: number,
  height: number,
): string | null => {
  // Episodes/seasons: prefer the series backdrop over the episode still.
  if (
    isTvChild(item) &&
    item.ParentBackdropItemId &&
    item.ParentBackdropImageTags?.length
  ) {
    return getItemImageUrl(api, item, "parentBackdrop", {
      width: width || undefined,
      height: height || undefined,
    });
  }
  return getItemImageUrl(api, item, "backdrop", {
    width: width || undefined,
    height: height || undefined,
  });
};

const buildLogoUrl = (api: Api, item: BaseItemDto): string | null =>
  getItemImageUrl(api, item, "logo", { height: HERO_LOGO_HEIGHT });

// An episode's Primary is a 16:9 still that crops badly in the portrait thumb
// slot; the `poster` kind picks the series poster instead.
const buildPosterUrl = (api: Api, item: BaseItemDto): string | null =>
  getItemImageUrl(api, item, "poster", { width: HERO_POSTER_WIDTH });

const buildBadges = (item: BaseItemDto): string[] => {
  const badges: string[] = [];
  if (item.ProductionYear) badges.push(String(item.ProductionYear));
  if (item.OfficialRating) badges.push(item.OfficialRating);
  if (item.RunTimeTicks) badges.push(runtimeTicksToMinutes(item.RunTimeTicks));
  return badges;
};

// The native view is purely presentational: every URL, label and badge is
// prepared here. A fully filtered-out group is never requested.
export const HomeHeroCarousel = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const router = useRouter();
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const lightHapticFeedback = useHaptic("light");
  const { width: windowWidth } = useWindowDimensions();
  const metrics = useMemo(() => heroMetrics(windowWidth), [windowWidth]);
  const segments = useSegments();
  const from = (segments as string[])[2] || "(home)";
  const imageHeaders = useHeadersForUrl(api?.basePath);

  const hiddenSections = settings?.hiddenHomeHeroSections;
  const hiddenMediaTypes = settings?.hiddenHomeHeroMediaTypes;
  // Default on, so the hero doesn't flash away before settings load.
  const showHeroCarousel = settings?.showHeroCarousel !== false;

  const filters = useMemo(() => {
    const {
      showMovies,
      showTv,
      showContinueWatching,
      showNextUp,
      showRecentlyAdded,
    } = resolveSources(hiddenSections ?? [], hiddenMediaTypes ?? []);

    const groupQuota = apportion(
      HERO_TARGET_COUNT,
      (
        [
          ["continueWatching", showContinueWatching],
          ["nextUp", showNextUp],
          ["recentlyAdded", showRecentlyAdded],
        ] as [HeroSection, boolean][]
      )
        .filter(([, enabled]) => enabled)
        .map(([section]) => [section, GROUP_WEIGHTS[section]]),
    );

    const mediaQuota = apportion(
      groupQuota.recentlyAdded ?? 0,
      (
        [
          ["movie", showMovies],
          ["tv", showTv],
        ] as [HomeHeroMediaType, boolean][]
      )
        .filter(([, enabled]) => enabled)
        .map(([mediaType]) => [mediaType, 1]),
    );

    return {
      showMovies,
      showTv,
      showContinueWatching,
      showNextUp,
      showRecentlyAddedMovies: showRecentlyAdded && showMovies,
      showRecentlyAddedTv: showRecentlyAdded && showTv,
      continueWatchingQuota: groupQuota.continueWatching ?? 0,
      nextUpQuota: groupQuota.nextUp ?? 0,
      recentlyAddedMovieQuota: mediaQuota.movie ?? 0,
      recentlyAddedTvQuota: mediaQuota.tv ?? 0,
    };
  }, [hiddenSections, hiddenMediaTypes]);

  const { data: entries } = useQuery({
    queryKey: [
      "home",
      "heroCarousel",
      user?.Id,
      hiddenSections?.join(",") ?? "",
      hiddenMediaTypes?.join(",") ?? "",
    ],
    queryFn: async (): Promise<HeroEntry[]> => {
      if (!api || !user?.Id) return [];

      const resumeTypes: BaseItemKind[] = [
        ...(filters.showMovies ? (["Movie"] as const) : []),
        ...(filters.showTv ? (["Episode"] as const) : []),
      ];

      // A failing endpoint drops its slides, not the whole carousel.
      const [resume, nextUp, latestMovies, latestTv] = await Promise.all([
        filters.showContinueWatching
          ? getLibraryApi(api)
              .getResumeItems({
                userId: user.Id,
                limit: overFetch(filters.continueWatchingQuota),
                includeItemTypes: resumeTypes,
                fields: ["Overview"],
                enableImageTypes: [...IMAGE_TYPES],
                imageTypeLimit: 1,
              })
              .catch(() => null)
          : null,
        filters.showNextUp
          ? getShowApi(api)
              .getNextUp({
                userId: user.Id,
                limit: overFetch(filters.nextUpQuota),
                fields: ["Overview"],
                enableImageTypes: [...IMAGE_TYPES],
                imageTypeLimit: 1,
                enableResumable: false,
              })
              .catch(() => null)
          : null,
        filters.showRecentlyAddedMovies
          ? getLibraryApi(api)
              .getLatestMedia({
                userId: user.Id,
                includeItemTypes: ["Movie"],
                limit: overFetch(filters.recentlyAddedMovieQuota),
                fields: ["Overview"],
                enableImageTypes: [...IMAGE_TYPES],
                imageTypeLimit: 1,
                groupItems: false,
              })
              .catch(() => null)
          : null,
        filters.showRecentlyAddedTv
          ? getLibraryApi(api)
              .getLatestMedia({
                userId: user.Id,
                includeItemTypes: ["Series", "Season", "Episode"],
                limit: overFetch(filters.recentlyAddedTvQuota),
                fields: ["Overview"],
                enableImageTypes: [...IMAGE_TYPES],
                imageTypeLimit: 1,
                groupItems: true,
              })
              .catch(() => null)
          : null,
      ]);

      const result: HeroEntry[] = [];
      const seenIds = new Set<string>();
      const seenSeries = new Set<string>();
      const seriesKey = (item: BaseItemDto) =>
        item.SeriesId || (item.Type === "Series" ? item.Id : undefined);

      const push = (
        item: BaseItemDto | null | undefined,
        section: HeroSection,
      ): boolean => {
        if (!item?.Id || seenIds.has(item.Id)) return false;
        // Resume returns both kinds, so the media filter applies to results too.
        const mediaType = mediaTypeOf(item);
        if (mediaType === "movie" && !filters.showMovies) return false;
        if (mediaType === "tv" && !filters.showTv) return false;
        // One card per show across the whole carousel.
        const key = seriesKey(item);
        if (key && seenSeries.has(key)) return false;
        seenIds.add(item.Id);
        if (key) seenSeries.add(key);
        result.push({ item, section });
        return true;
      };

      const buckets = [
        {
          section: "continueWatching" as const,
          candidates: resume?.data.Items ?? [],
          quota: filters.continueWatchingQuota,
        },
        {
          section: "nextUp" as const,
          candidates: nextUp?.data.Items ?? [],
          quota: filters.nextUpQuota,
        },
        {
          section: "recentlyAdded" as const,
          candidates: latestMovies?.data ?? [],
          quota: filters.recentlyAddedMovieQuota,
        },
        {
          section: "recentlyAdded" as const,
          candidates: latestTv?.data ?? [],
          quota: filters.recentlyAddedTvQuota,
        },
      ];

      // Per-bucket cursors: backfill resumes where the quota pass stopped.
      const cursors = buckets.map(() => 0);
      const takeFrom = (index: number): boolean => {
        const { candidates, section } = buckets[index];
        while (cursors[index] < candidates.length) {
          const item = candidates[cursors[index]];
          cursors[index] += 1;
          if (push(item, section)) return true;
        }
        return false;
      };

      buckets.forEach((bucket, index) => {
        for (let taken = 0; taken < bucket.quota; taken++) {
          if (result.length >= HERO_TARGET_COUNT) return;
          if (!takeFrom(index)) break;
        }
      });

      // Backfill round-robin so no single group takes the whole remainder.
      let progressed = true;
      while (result.length < HERO_TARGET_COUNT && progressed) {
        progressed = false;
        for (let index = 0; index < buckets.length; index++) {
          if (result.length >= HERO_TARGET_COUNT) break;
          if (takeFrom(index)) progressed = true;
        }
      }

      // Regroup backfilled slides; the sort is stable within a group.
      result.sort(
        (a, b) =>
          ALL_SECTIONS.indexOf(a.section) - ALL_SECTIONS.indexOf(b.section),
      );

      return result;
    },
    enabled:
      isHeroCarouselAvailable() && showHeroCarousel && !!api && !!user?.Id,
    staleTime: 60 * 1000,
  });

  const items = useMemo<HeroCarouselItem[]>(() => {
    if (!api || !entries) return [];
    return entries.map(({ item, section }) => ({
      id: item.Id!,
      title: (isTvChild(item) ? item.SeriesName : item.Name) || item.Name || "",
      subtitle: buildSubtitle(item),
      overview: item.Overview || "",
      label: t(SECTION_LABEL_KEYS[section]),
      labelIcon: SECTION_ICONS[section],
      backdropUrl: buildBackdropUrl(
        api,
        item,
        metrics.backdropWidth,
        metrics.backdropHeight,
      ),
      logoUrl: buildLogoUrl(api, item),
      posterUrl: buildPosterUrl(api, item),
      badges: buildBadges(item),
      communityRating: item.CommunityRating ?? null,
      progress: item.UserData?.PlayedPercentage
        ? item.UserData.PlayedPercentage / 100
        : null,
    }));
  }, [api, entries, t, metrics.backdropWidth, metrics.backdropHeight]);

  // updateSettings drops an admin-locked setting, so its row would be a dead tap.
  const filterSections = useMemo<HeroCarouselFilterSection[]>(() => {
    const sections: HeroCarouselFilterSection[] = [];
    if (pluginSettings?.hiddenHomeHeroSections?.locked !== true) {
      sections.push({
        key: "groups",
        title: t("home.hero.groups"),
        options: ALL_SECTIONS.map((section) => ({
          key: `${SECTION_KEY_PREFIX}${section}`,
          label: t(SECTION_LABEL_KEYS[section]),
          enabled: !(hiddenSections ?? []).includes(section),
        })),
      });
    }
    if (pluginSettings?.hiddenHomeHeroMediaTypes?.locked !== true) {
      sections.push({
        key: "media",
        title: t("home.hero.media"),
        options: ALL_MEDIA_TYPES.map((mediaType) => ({
          key: `${MEDIA_KEY_PREFIX}${mediaType}`,
          label: t(MEDIA_LABEL_KEYS[mediaType]),
          enabled: !(hiddenMediaTypes ?? []).includes(mediaType),
        })),
      });
    }
    if (pluginSettings?.showHeroCarousel?.locked !== true) {
      sections.push({
        key: "visibility",
        options: [
          {
            key: VISIBILITY_KEY,
            label: t("home.hero.disable"),
            // One-way: the hero is gone once off, the way back is settings.
            enabled: true,
            destructive: true,
          },
        ],
      });
    }
    return sections;
  }, [t, hiddenSections, hiddenMediaTypes, pluginSettings]);

  const handleFilterToggle = useCallback(
    (event: { nativeEvent: HeroCarouselFilterToggleEvent }) => {
      const { key } = event.nativeEvent;
      lightHapticFeedback();
      if (key === VISIBILITY_KEY) {
        updateSettings({ showHeroCarousel: false });
        return;
      }
      if (key.startsWith(SECTION_KEY_PREFIX)) {
        const section = key.slice(SECTION_KEY_PREFIX.length) as HomeHeroSection;
        const next = toggleHidden(hiddenSections ?? [], section);
        if (!hasAnySource(next, hiddenMediaTypes ?? [])) return;
        updateSettings({ hiddenHomeHeroSections: next });
        return;
      }
      if (key.startsWith(MEDIA_KEY_PREFIX)) {
        const mediaType = key.slice(
          MEDIA_KEY_PREFIX.length,
        ) as HomeHeroMediaType;
        const next = toggleHidden(hiddenMediaTypes ?? [], mediaType);
        if (!hasAnySource(hiddenSections ?? [], next)) return;
        updateSettings({ hiddenHomeHeroMediaTypes: next });
      }
    },
    [hiddenSections, hiddenMediaTypes, updateSettings, lightHapticFeedback],
  );

  const handleItemPress = useCallback(
    (event: { nativeEvent: HeroCarouselItemPressEvent }) => {
      const entry = entries?.find(
        ({ item }) => item.Id === event.nativeEvent.id,
      );
      if (!entry) return;
      lightHapticFeedback();
      router.push(getItemNavigation(entry.item, from) as any);
    },
    [entries, from, router, lightHapticFeedback],
  );

  // Stay mounted when filters emptied it, so the filter button stays reachable.
  const hasActiveFilters =
    (hiddenSections?.length ?? 0) > 0 || (hiddenMediaTypes?.length ?? 0) > 0;
  if (!isHeroCarouselAvailable() || !showHeroCarousel) return null;
  if (items.length === 0 && !hasActiveFilters) return null;

  return (
    <HeroCarouselView
      items={items}
      imageHeaders={imageHeaders}
      filterSections={filterSections}
      filterLabel={t("home.hero.filter")}
      maxFontScale={heroCardMaxFontScale(windowWidth)}
      onItemPress={handleItemPress}
      onFilterToggle={handleFilterToggle}
      style={{
        width: "100%",
        height: metrics.cardHeight + DOTS_AREA,
        marginTop: 8,
      }}
    />
  );
};
