import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { ManhwaCardOptions } from "@/adafin/media/fromManhwa";
import { ChapterRow } from "@/features/detail/manhwa/ChapterRow";
import { UnitsSheet } from "@/features/detail/UnitsSheet";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { SeriesRef } from "@/features/manhwa/downloads/downloads";
import { queuedProgress } from "@/features/manhwa/progress/progressSync";

/** A chapter with a read still queued on the device shows that read. */
const withQueuedRead = (chapter: Chapter): Chapter => {
  const queued = queuedProgress(chapter.id);
  if (!queued) return chapter;
  return {
    ...chapter,
    progress: {
      page: queued.position,
      completed: queued.position >= queued.pagesCount,
      readDate: queued.modified,
    },
  };
};

export interface ChaptersSheetProps {
  open: boolean;
  onClose: () => void;
  /** The reader's list: the server's, or offline the downloaded chapters. */
  chapters: readonly Chapter[];
  currentId: string;
  /** The page on screen, for the current chapter's "Reading · page n of m". */
  position: number;
  count: number;
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onOpen: (chapter: Chapter) => void;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
}

/**
 * The reader's Chapters sheet (design brief §4.6): the shared units sheet
 * with the series page's chapter rows, from chapter 1 on, opened on the
 * chapter being read. Reads still queued on the device show as they will
 * once the server has them.
 */
export function ChaptersSheet({
  open,
  onClose,
  chapters,
  currentId,
  position,
  count,
  series,
  seriesRef,
  cardOptions,
  onOpen,
  onMenu,
}: ChaptersSheetProps) {
  const { t } = useTranslation();
  // Read again each time the sheet opens: the queue moves while reading.
  const items = useMemo(() => {
    void open;
    return chapters.map(withQueuedRead);
  }, [open, chapters]);
  const byId = useMemo(
    () => new Map(chapters.map((chapter) => [chapter.id, chapter])),
    [chapters],
  );
  const openById = useCallback(
    (bookId: string) => {
      const chapter = byId.get(bookId);
      if (chapter) onOpen(chapter);
    },
    [byId, onOpen],
  );
  const currentLabel =
    count > 0
      ? t("adafin.reader.reading_page", { page: position, count })
      : undefined;

  return (
    <UnitsSheet
      open={open}
      onClose={onClose}
      title={t("adafin.manhwa.chapters")}
      eyebrow={series.title}
      items={items}
      keyOf={keyOf}
      currentKey={currentId}
      renderRow={(chapter, current) => (
        <ChapterRow
          chapter={chapter}
          series={series}
          seriesRef={seriesRef}
          cardOptions={cardOptions}
          onOpen={openById}
          onMenu={onMenu}
          current={current}
          currentLabel={current ? currentLabel : undefined}
        />
      )}
    />
  );
}

const keyOf = (chapter: Chapter) => chapter.id;
