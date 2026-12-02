import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import { seriesDownloads } from "@/features/manhwa/downloads/downloadIndex";
import { useDownloadRecords } from "@/features/manhwa/downloads/useDownloads";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom } from "@/utils/atoms/api";
import type { HomeCardContext } from "./cards";

/** What Home's cards need to be built: images, the session, downloads. */
export const useHomeCardContext = (): HomeCardContext => {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const { session } = useManhwaContext();
  const { width: windowWidth } = useWindowDimensions();
  const { downloadedItems } = useDownload();
  const records = useDownloadRecords();

  const videoIds = useMemo(
    () =>
      new Set(
        downloadedItems
          .map((downloaded) => downloaded.item.Id ?? "")
          .filter(Boolean),
      ),
    [downloadedItems],
  );
  const { books, series } = useMemo(() => {
    const readable = new Set<string>();
    for (const record of records) {
      if (record.copy) readable.add(record.bookId);
    }
    const withChapters = new Set(
      seriesDownloads(records)
        .filter((entry) => entry.downloaded > 0)
        .map((entry) => entry.seriesId),
    );
    return { books: readable, series: withChapters };
  }, [records]);

  return useMemo<HomeCardContext>(
    () => ({
      t,
      api,
      manhwa: {
        imageHeaders: (uri: string) => session?.imageHeaders(uri),
        admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
      },
      downloadedItems: videoIds,
      downloadedBooks: books,
      downloadedSeries: series,
      heroWidth: windowWidth,
    }),
    [t, api, session, videoIds, books, series, windowWidth],
  );
};
