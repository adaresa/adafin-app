// What a series page shows and does, for each platform's page to lay out.
import { useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DETAIL_CHAPTER_ORDER_STORAGE_KEY } from "@/constants/Detail";
import { MANHWA_LIST_WITHOUT_SEARCH } from "@/constants/Manhwa";
import {
  type ChapterOrder,
  manhwaPrimary,
  manhwaProgress,
  orderChapters,
} from "@/features/detail/manhwa/presentation";
import { type Chapter, filterChapters } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { offlineChapters } from "@/features/manhwa/downloads/downloadIndex";
import {
  offlineSeries,
  type SeriesRef,
} from "@/features/manhwa/downloads/downloads";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/features/manhwa/downloads/useDownloads";
import { offlineResume } from "@/features/manhwa/progress/offlineResume";
import {
  useKnownPlaces,
  useNewestPlace,
} from "@/features/manhwa/progress/places";
import { usePrefetchChapterStart } from "@/features/manhwa/reader/prefetch";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import useRouter from "@/hooks/useAppRouter";
import type { ManhwaCardOptions } from "@/utils/media/fromManhwa";
import { storage } from "@/utils/mmkv";
import { manhwaReaderHref } from "./navigation";
import {
  useManhwaChapters,
  useManhwaContext,
  useManhwaLibrary,
} from "./queries";
import { useChapterMarks } from "./useChapterMarks";

const withOfflineResume = (
  series: LibrarySeries | undefined,
  chapters: readonly Chapter[],
  place: Parameters<typeof offlineResume>[2],
) => (series ? offlineResume(series, chapters, place) : undefined);

const readOrder = (): ChapterOrder =>
  storage.getString(DETAIL_CHAPTER_ORDER_STORAGE_KEY) === "oldest"
    ? "oldest"
    : "newest";

export const useSeriesPage = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { seriesId, offline: offlineParam } = useLocalSearchParams<{
    seriesId: string;
    offline?: string;
  }>();
  // Opened from Downloads: the downloaded chapters only.
  const fromDownloads = offlineParam === "true";
  const { session, access, server, userId } = useManhwaContext();
  const library = useManhwaLibrary();
  const chapters = useManhwaChapters(seriesId, library);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<ChapterOrder>(readOrder);
  const records = useDownloadRecords();
  const serviceOffline = useManhwaOffline(access);
  const offline = serviceOffline || fromDownloads;
  // The device's newest read wins over a library that has not caught up.
  const newestPlace = useNewestPlace({ server, userId });
  const places = useKnownPlaces({ server, userId });

  const offlineList = useMemo(
    () => (offline && seriesId ? offlineChapters(records, seriesId) : []),
    [offline, records, seriesId],
  );
  const librarySeries = library.data?.find((entry) => entry.id === seriesId);
  // One object while nothing changes, so the memoised rows stay as they are.
  const series = useMemo(
    () =>
      librarySeries
        ? newestPlace(librarySeries)
        : offline && seriesId
          ? withOfflineResume(
              offlineSeries(records, seriesId),
              offlineList,
              places.get(seriesId),
            )
          : undefined,
    [
      librarySeries,
      newestPlace,
      offline,
      seriesId,
      records,
      offlineList,
      places,
    ],
  );
  const chapterList = offline ? offlineList : chapters.data;

  const visibleChapters = useMemo(
    () => orderChapters(filterChapters(chapterList ?? [], query), order),
    [chapterList, query, order],
  );

  const primary = series
    ? manhwaPrimary(t, series, chapterList?.[0])
    : undefined;
  // Prefetches what Read opens, unless it is downloaded or we are offline.
  const openTarget = primary?.target;
  const openDownloaded = records.some(
    (record) => record.bookId === openTarget?.bookId && record.copy,
  );
  usePrefetchChapterStart(openTarget, !offline && !openDownloaded);

  const cardOptions = useMemo<ManhwaCardOptions>(
    () => ({
      t,
      imageHeaders: (uri: string) => session?.imageHeaders(uri),
      admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
    }),
    [t, session],
  );

  const open = useCallback(
    (bookId: string, page?: number) => {
      if (seriesId) router.push(manhwaReaderHref(seriesId, bookId, page));
    },
    [router, seriesId],
  );

  const seriesRef = useMemo<SeriesRef | undefined>(
    () =>
      series
        ? { id: series.id, title: series.title, coverUrl: series.coverUrl }
        : undefined,
    [series?.id, series?.title, series?.coverUrl],
  );
  const loadedChapters = !offline ? chapters.data : undefined;

  const marksOf = useChapterMarks(seriesId, loadedChapters);
  const toggleOrder = useCallback(() => {
    setOrder((current) => {
      const next = current === "newest" ? "oldest" : "newest";
      storage.set(DETAIL_CHAPTER_ORDER_STORAGE_KEY, next);
      return next;
    });
  }, []);

  return {
    session,
    access,
    library,
    chapters,
    series,
    seriesRef,
    offline,
    /** The reading service is out of reach, so `offline` isn't the user's pick. */
    serviceOffline,
    chapterList,
    /** The server's list, which marks and downloads need. */
    loadedChapters,
    visibleChapters,
    query,
    setQuery,
    searchable:
      (chapterList?.length ?? 0) > MANHWA_LIST_WITHOUT_SEARCH || Boolean(query),
    order,
    toggleOrder,
    marksOf,
    cardOptions,
    primary,
    // Offline it counts what is on the device.
    progress: series
      ? manhwaProgress(
          t,
          offline ? { ...series, chapters: offlineList.length } : series,
          offline,
        )
      : undefined,
    openTarget,
    open,
  };
};

export type SeriesPage = ReturnType<typeof useSeriesPage>;
