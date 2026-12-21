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

export interface ChapterMenuItem {
  label: string;
  run: () => void;
  destructive?: boolean;
}

/**
 * A bulk download shows its size first and is refused without room plus the
 * margin; one that will wait for Wi-Fi says so and offers to allow cellular.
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

  /** What the chapter's download can do now. */
  const chapterItems = useCallback(
    (series: SeriesRef, chapter: Chapter): ChapterMenuItem[] => {
      const owner = currentOwner();
      const record = owner ? downloadIndex.get(owner, chapter.id) : undefined;
      const status = downloadStatus(record);
      const download = {
        label: t("adafin.downloads.download_chapter"),
        run: () => downloadOne(series, chapter),
      };
      if (status === "none") return [download];
      const actions: ChapterMenuItem[] = [];
      if (status === "failed" || (status === "stale" && record?.job)) {
        actions.push({
          label: t("adafin.downloads.retry_download"),
          run: () => retryDownload(chapter.id),
        });
      }
      if (status === "stale" && !record?.job) actions.push(download);
      actions.push({
        label:
          status === "queued" || status === "downloading"
            ? t("adafin.downloads.cancel_download")
            : t("adafin.downloads.remove_download"),
        run: () => void removeDownload(chapter.id),
        destructive: true,
      });
      return actions;
    },
    [t, downloadOne],
  );

  const showChapterMenu = useCallback(
    (chapter: Chapter, actions: readonly ChapterMenuItem[]) => {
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
    [t, showActionSheetWithOptions],
  );

  /** Downloads a chapter with nothing on the device at once, without asking. */
  const chapterMenu = useCallback(
    (series: SeriesRef, chapter: Chapter) => {
      const items = chapterItems(series, chapter);
      if (items.length === 1 && !items[0].destructive) items[0].run();
      else showChapterMenu(chapter, items);
    },
    [chapterItems, showChapterMenu],
  );

  return {
    downloadOne,
    downloadMany,
    chapterItems,
    showChapterMenu,
    chapterMenu,
    estimating,
  };
};
