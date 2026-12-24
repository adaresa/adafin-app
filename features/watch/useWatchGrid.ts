import type { ItemFilter } from "@jellyfin/sdk/lib/generated-client/models";
import { getFilterApi, getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { WATCH_GRID_PAGE_SIZE } from "@/constants/Watch";
import { buildLibraryItemsQuery } from "@/features/watch/library/libraryItemsQuery";
import { posterCaption } from "@/features/watch/posterCaption";
import { useServerVersion } from "@/hooks/useServerVersion";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  type FilterByOption,
  sortOptionsFor,
  useFilterOptions,
} from "@/utils/atoms/filters";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { storage } from "@/utils/mmkv";
import {
  DEFAULT_GRID_PREFS,
  type GridPrefs,
  isFiltered,
  readGridPrefs,
  writeGridPrefs,
} from "./gridPrefs";
import { SHELF_TYPES, type ShelfLibrary } from "./useWatchData";

/** A library's grid without its look: the sort and filters, kept on the device, and the titles they give, page by page. */
export function useWatchGrid(library: ShelfLibrary, posterWidth: number) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id ?? undefined;
  const server = api?.basePath;
  const serverVersion = useServerVersion();
  const { downloadedItems } = useDownload();
  const parentId = library.Id ?? "";
  const collectionType = library.CollectionType;
  const itemType = SHELF_TYPES[collectionType];
  const [prefs, setPrefs] = useState<GridPrefs>(() =>
    readGridPrefs(storage, parentId),
  );
  const generalFilters = useFilterOptions(prefs.filterBy);

  const update = useCallback(
    (change: Partial<GridPrefs>) => {
      setPrefs((before) => {
        const next = { ...before, ...change };
        writeGridPrefs(storage, parentId, next);
        return next;
      });
    },
    [parentId],
  );
  const resetFilters = () =>
    update({
      filterBy: DEFAULT_GRID_PREFS.filterBy,
      genres: DEFAULT_GRID_PREFS.genres,
      years: DEFAULT_GRID_PREFS.years,
    });

  const sortOptions = sortOptionsFor(collectionType);

  const filterChoices = useQuery({
    queryKey: ["adafin-watch-filters", server, userId, parentId],
    enabled: Boolean(api && userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await getFilterApi(api!).getQueryFiltersLegacy({
        userId,
        parentId,
        includeItemTypes: [itemType],
      });
      return {
        genres: data.Genres ?? [],
        years: (data.Years ?? []).map(String).reverse(),
      };
    },
  });

  const items = useInfiniteQuery({
    queryKey: [
      "adafin-watch-grid",
      server,
      userId,
      parentId,
      prefs.sortBy,
      prefs.sortOrder,
      prefs.filterBy.join(","),
      prefs.genres.join(","),
      prefs.years.join(","),
      serverVersion ?? "",
    ],
    enabled: Boolean(api && userId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const query = buildLibraryItemsQuery({
        userId,
        libraryId: parentId,
        collectionType,
        sortBy: prefs.sortBy,
        sortOrder: prefs.sortOrder,
        filterBy: prefs.filterBy as ItemFilter[],
        genres: prefs.genres,
        officialRatings: [],
        years: prefs.years,
        tags: [],
        serverVersion,
      });
      const { data } = await getLibraryApi(api!).getItems({
        ...query,
        startIndex: pageParam,
        limit: WATCH_GRID_PAGE_SIZE,
        fields: ["PrimaryImageAspectRatio", "SortName"],
        imageTypeLimit: 1,
        enableImageTypes: ["Primary", "Backdrop", "Thumb"],
        enableUserData: true,
      });
      return { items: data.Items ?? [], total: data.TotalRecordCount ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
  });

  const downloaded = useMemo(
    () => new Set(downloadedItems.map((entry) => entry.item.Id ?? "")),
    [downloadedItems],
  );
  const cards = useMemo(
    () =>
      (items.data?.pages ?? [])
        .flatMap((page) => page.items)
        .map((item) =>
          fromJellyfin(item, {
            api,
            t,
            downloaded: downloaded.has(item.Id ?? ""),
            caption: posterCaption(item, collectionType),
            posterWidth: posterWidth,
          }),
        )
        .filter((card) => card !== undefined),
    [items.data, api, t, downloaded, posterWidth, collectionType],
  );
  const total = items.data?.pages[0]?.total;

  const sortLabel =
    sortOptions.find((option) => option.key === prefs.sortBy)?.value ?? "";
  const filterLabel = (value: FilterByOption) =>
    generalFilters.find((option) => option.key === value)?.value ?? "";
  const filtered = isFiltered(prefs);

  return {
    prefs,
    update,
    resetFilters,
    sortOptions,
    generalFilters,
    filterChoices,
    items,
    cards,
    total,
    sortLabel,
    filterLabel,
    filtered,
  };
}
