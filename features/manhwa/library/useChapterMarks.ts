import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { ChapterMenuItem } from "@/features/manhwa/downloads/useDownloadActions";
import { isRead, withQueuedRead } from "@/features/manhwa/progress/chapterRead";
import {
  markChaptersRead,
  markChapterUnread,
} from "@/features/manhwa/progress/markChapters";
import { useManhwaContext } from "./queries";

/** A chapter's Mark as read and unread, for its long-press menu. */
export const useChapterMarks = (
  seriesId: string | undefined,
  /** The whole series in reading order. */
  chapters: readonly Chapter[] | undefined,
) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { server, userId } = useManhwaContext();

  return useCallback(
    (chapter: Chapter): ChapterMenuItem[] => {
      if (!seriesId || !chapters) return [];
      const target = {
        queryClient,
        scope: { serverKey: server, userId },
        seriesId,
      };
      const items: ChapterMenuItem[] = [];
      if (!isRead(chapter)) {
        items.push({
          label: t("adafin.manhwa.mark_read"),
          run: () => void markChaptersRead(target, [chapter]),
        });
      }
      if (withQueuedRead(chapter).progress) {
        items.push({
          label: t("adafin.manhwa.mark_unread"),
          run: () =>
            void markChapterUnread(target, chapter.id).catch(() =>
              Alert.alert(
                t("adafin.manhwa.mark_unread_failed_title"),
                t("adafin.manhwa.unavailable_message"),
              ),
            ),
        });
      }
      const at = chapters.findIndex((entry) => entry.id === chapter.id);
      const earlier = chapters
        .slice(0, Math.max(0, at))
        .filter((entry) => !isRead(entry));
      if (earlier.length > 0) {
        items.push({
          label: t("adafin.manhwa.mark_earlier_read"),
          // Asked first: undoing it is one chapter at a time.
          run: () =>
            Alert.alert(
              t("adafin.manhwa.mark_earlier_title"),
              t("adafin.manhwa.mark_earlier_message", {
                count: earlier.length,
                number: chapter.number,
              }),
              [
                { text: t("common.cancel"), style: "cancel" },
                {
                  text: t("adafin.manhwa.mark_read"),
                  onPress: () => void markChaptersRead(target, earlier),
                },
              ],
            ),
        });
      }
      return items;
    },
    [t, queryClient, server, userId, seriesId, chapters],
  );
};
