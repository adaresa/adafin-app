import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { useActionSheet } from "@/hooks/useActionSheet";
import { downloadStatus } from "./downloadIndex";
import {
  currentOwner,
  downloadBlocker,
  downloadIndex,
  enqueueChapters,
  estimateChapters,
  hasSpaceFor,
  removeDownload,
  retryDownload,
  type SeriesRef,
  setDownloadSettings,
} from "./downloads";
import { formatBytes, notYetDownloaded } from "./selection";

/**
 * Starting and managing downloads from the series page and the reader, with
 * the checks the spec asks for (§2.4, §2.6): a bulk download shows its size
 * first and is refused without room for it plus the margin; a download that
 * will wait for Wi-Fi says so and offers to allow cellular.
 */
export const useDownloadActions = () => {
  const { t } = useTranslation();
  const { showActionSheetWithOptions } = useActionSheet();
  const [estimating, setEstimating] = useState(false);

  const explainWait = useCallback(() => {
    if (downloadBlocker() !== "wifi_only") return;
    Alert.alert(
      t("adafin.downloads.wifi_title"),
      t("adafin.downloads.wifi_message"),
      [
        { text: t("adafin.downloads.ok"), style: "cancel" },
        {
          text: t("adafin.downloads.allow_cellular"),
          onPress: () => setDownloadSettings({ allowCellular: true }),
        },
      ],
    );
  }, [t]);

  const downloadOne = useCallback(
    (series: SeriesRef, chapter: Chapter) => {
      if (enqueueChapters(series, [chapter]) > 0) explainWait();
    },
    [explainWait],
  );

  const downloadMany = useCallback(
    async (series: SeriesRef, chapters: readonly Chapter[]) => {
      const owner = currentOwner();
      if (!owner) return;
      const todo = notYetDownloaded(chapters, (bookId) =>
        downloadIndex.get(owner, bookId),
      );
      if (todo.length === 0) {
        Alert.alert(t("adafin.downloads.nothing_to_download"));
        return;
      }
      setEstimating(true);
      let bytes = 0;
      try {
        bytes = (await estimateChapters(todo)).bytes;
      } finally {
        setEstimating(false);
      }
      const size = formatBytes(bytes);
      if (!hasSpaceFor(bytes)) {
        Alert.alert(
          t("adafin.downloads.not_enough_space_title"),
          t("adafin.downloads.not_enough_space_message", { size }),
        );
        return;
      }
      Alert.alert(
        t("adafin.downloads.confirm_title"),
        t("adafin.downloads.confirm_message", { count: todo.length, size }),
        [
          { text: t("adafin.downloads.cancel"), style: "cancel" },
          {
            text: t("adafin.downloads.download"),
            onPress: () => {
              if (enqueueChapters(series, todo) > 0) explainWait();
            },
          },
        ],
      );
    },
    [t, explainWait],
  );

  /** The menu of a chapter that is queued, failed or downloaded. */
  const chapterMenu = useCallback(
    (series: SeriesRef, chapter: Chapter) => {
      const owner = currentOwner();
      const record = owner ? downloadIndex.get(owner, chapter.id) : undefined;
      const status = downloadStatus(record);
      if (status === "none") {
        downloadOne(series, chapter);
        return;
      }
      const actions: {
        label: string;
        run: () => void;
        destructive?: boolean;
      }[] = [];
      if (status === "failed" || (status === "stale" && record?.job)) {
        actions.push({
          label: t("adafin.downloads.retry_download"),
          run: () => retryDownload(chapter.id),
        });
      }
      if (status === "stale" && !record?.job) {
        actions.push({
          label: t("adafin.downloads.download_chapter"),
          run: () => downloadOne(series, chapter),
        });
      }
      actions.push({
        label:
          status === "queued" || status === "downloading"
            ? t("adafin.downloads.cancel_download")
            : t("adafin.downloads.remove_download"),
        run: () => void removeDownload(chapter.id),
        destructive: true,
      });
      const options = [
        ...actions.map((action) => action.label),
        t("adafin.downloads.cancel"),
      ];
      showActionSheetWithOptions(
        {
          title: t("adafin.downloads.chapter_options", {
            number: chapter.number,
          }),
          options,
          cancelButtonIndex: options.length - 1,
          destructiveButtonIndex: actions.findIndex(
            (action) => action.destructive,
          ),
        },
        (index) => {
          if (index !== undefined && index < actions.length) {
            actions[index].run();
          }
        },
      );
    },
    [t, downloadOne, showActionSheetWithOptions],
  );

  return { downloadOne, downloadMany, chapterMenu, estimating };
};
