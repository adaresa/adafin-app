// What the Read tab shows and does, for each platform's page to lay out.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  MANHWA_LIST_WITHOUT_SEARCH,
  READ_SORT_STORAGE_KEY,
} from "@/constants/Manhwa";
import { cardsFor, type HeroModel, heroModel } from "@/features/home/cards";
import type { HomeEntry } from "@/features/home/feed";
import { useContinueMenu } from "@/features/home/useContinueMenu";
import { useHomeActions } from "@/features/home/useHomeActions";
import { useHomeCardContext } from "@/features/home/useHomeCardContext";
import {
  filterByTitle,
  type LibrarySeries,
} from "@/features/manhwa/api/library";
import { seriesDownloads } from "@/features/manhwa/downloads/downloadIndex";
import { offlineSeries } from "@/features/manhwa/downloads/downloads";
import {
  useDownloadRecords,
  useManhwaOffline,
} from "@/features/manhwa/downloads/useDownloads";
import { manhwaSeriesHref } from "@/features/manhwa/library/navigation";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { useActionSheet } from "@/hooks/useActionSheet";
import useRouter from "@/hooks/useAppRouter";
import type { CardModel } from "@/utils/media/cardModel";
import { fromManhwaResume, fromManhwaSeries } from "@/utils/media/fromManhwa";
import { storage } from "@/utils/mmkv";
import {
  readSort,
  SERIES_SORTS,
  type SeriesSort,
  sortSeries,
} from "./seriesSort";
import { useReadFeed } from "./useReadFeed";

export const useReadPage = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { showActionSheetWithOptions } = useActionSheet();
  const { session, access } = useManhwaContext();
  const feed = useReadFeed();
  const { library } = feed;
  const context = useHomeCardContext();
  const actions = useHomeActions();
  const records = useDownloadRecords();
  const offline = useManhwaOffline(access);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SeriesSort>(() => readSort(storage));
  const [retrying, setRetrying] = useState(false);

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
  const all = offline ? offlineLibrary : (feed.series ?? []);
  // A library already in memory shows while the session reconnects.
  const blocked = offline
    ? offlineLibrary.length === 0
    : !library.data && (access.state !== "ready" || library.isError);
  const visible = useMemo(
    () => sortSeries(filterByTitle(all, query), sort),
    [all, query, sort],
  );

  const manhwaOptions = useCallback(
    (series: LibrarySeries) => ({
      t: context.t,
      ...context.manhwa,
      downloaded: context.downloadedSeries.has(series.id),
    }),
    [context],
  );
  const hero = useMemo(
    () =>
      offline
        ? []
        : feed.hero
            .map((entry) => heroModel(entry, context))
            .filter((model): model is HeroModel => model !== undefined),
    [offline, feed.hero, context],
  );
  const continueByKey = useMemo(
    () =>
      new Map<string, HomeEntry>(
        feed.continueReading.map((entry) => [entry.key, entry]),
      ),
    [feed.continueReading],
  );
  const continueCards = useMemo(
    () =>
      offline
        ? []
        : cardsFor(
            feed.continueReading,
            (entry) => {
              if (entry.source !== "manhwa") return undefined;
              const card = fromManhwaResume(entry.series, {
                ...manhwaOptions(entry.series),
                downloaded: context.downloadedBooks.has(
                  entry.series.resume?.bookId ?? "",
                ),
              });
              if (!card) return undefined;
              // A poster here: "Ch. 52 · 49 pages left" is what fits under it.
              const left = card.progress?.left;
              return {
                ...card,
                id: entry.key,
                subtitle: [
                  entry.series.resume &&
                    t("adafin.reader.chapter_short", {
                      number: entry.series.resume.number,
                    }),
                  left,
                ]
                  .filter(Boolean)
                  .join(" · "),
              };
            },
            context,
          ),
    [offline, feed.continueReading, manhwaOptions, context, t],
  );

  const continueMenu = useContinueMenu({
    open: actions.open,
    row: "continueReading",
  });
  const openContinueMenu = useCallback(
    (card: CardModel) => {
      const entry = continueByKey.get(card.id);
      if (entry) continueMenu(entry, card.title);
    },
    [continueByKey, continueMenu],
  );
  const { open } = actions;
  const openCard = useCallback(
    (card: CardModel) => {
      if (card.route) open(card.route);
    },
    [open],
  );
  const openSeries = useCallback(
    (series: LibrarySeries) => router.push(manhwaSeriesHref(series.id)),
    [router],
  );
  const cardOf = useCallback(
    (series: LibrarySeries) => fromManhwaSeries(series, manhwaOptions(series)),
    [manhwaOptions],
  );
  const cover = useCallback(
    (series: LibrarySeries) => cardOf(series).poster,
    [cardOf],
  );

  const chooseSort = useCallback(() => {
    const labels = SERIES_SORTS.map((value) => t(`adafin.read.sort_${value}`));
    showActionSheetWithOptions(
      {
        title: t("adafin.read.sort_by"),
        options: [...labels, t("common.cancel")],
        cancelButtonIndex: labels.length,
        checkedButtonIndex: SERIES_SORTS.indexOf(sort),
      },
      (index) => {
        const next = index !== undefined ? SERIES_SORTS[index] : undefined;
        if (!next) return;
        setSort(next);
        storage.set(READ_SORT_STORAGE_KEY, next);
      },
    );
  }, [showActionSheetWithOptions, t, sort]);

  const retryAccess = useCallback(async () => {
    if (!session) return;
    setRetrying(true);
    try {
      await session.exchange();
    } finally {
      setRetrying(false);
    }
  }, [session]);

  return {
    feed,
    library,
    access,
    offline,
    /** Nothing to show but why: no access, or no answer. */
    blocked,
    loading: !offline && !library.data,
    /** Every series, unsorted. */
    all,
    /** Those matching `query`, sorted. */
    visible,
    query,
    setQuery,
    searchable: all.length > MANHWA_LIST_WITHOUT_SEARCH || Boolean(query),
    sort,
    chooseSort,
    hero,
    actions,
    continueCards,
    continueMenu,
    openCard,
    openContinueMenu,
    hasNewChapters: feed.newChapters.some((group) =>
      group.entries.some(({ series }) => !feed.newInSight.has(series.id)),
    ),
    cardOf,
    cover,
    openSeries,
    retryAccess,
    retrying,
  };
};
