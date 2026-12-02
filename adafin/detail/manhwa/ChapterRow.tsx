import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DownloadControl } from "@/adafin/design/components/DownloadControl";
import { UnitRow } from "@/adafin/design/components/UnitRow";
import type { Chapter } from "@/adafin/manhwa/api/chapters";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { downloadStatus } from "@/adafin/manhwa/downloads/downloadIndex";
import type { SeriesRef } from "@/adafin/manhwa/downloads/downloads";
import {
  useDownloadEngineState,
  useDownloadRecord,
} from "@/adafin/manhwa/downloads/useDownloads";
import {
  type ManhwaCardOptions,
  unitFromManhwaChapter,
} from "@/adafin/media/fromManhwa";
import { chapterControl } from "./presentation";

/**
 * One chapter on the series page and in the reader's Chapters sheet (design
 * brief §4.4 slot 6, §4.6): the M7 unit row with the cover standing in for a
 * thumbnail (decision 7: the blurred cover until the bridge serves first
 * pages), pages and status ("New" in accent, "Read", "N pages left"), and the
 * one download control. A tap opens the chapter; a long press or a press on
 * the control opens its download menu (download, cancel, retry, remove).
 *
 * `current` marks the chapter open in the reader; `currentLabel` then
 * replaces its status ("Reading · page 14 of 63").
 */
export const ChapterRow = memo(function ChapterRow({
  chapter,
  series,
  seriesRef,
  cardOptions,
  onOpen,
  onMenu,
  current,
  currentLabel,
}: {
  chapter: Chapter;
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onOpen: (bookId: string) => void;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
  current?: boolean;
  currentLabel?: string;
}) {
  const { t } = useTranslation();
  const record = useDownloadRecord(chapter.id);
  const status = downloadStatus(record);
  const unit = useMemo(() => {
    const base = unitFromManhwaChapter(chapter, series, {
      ...cardOptions,
      downloaded: Boolean(record?.copy),
    });
    const labelled =
      current && currentLabel
        ? {
            ...base,
            statusLabel: currentLabel,
            accessibilityLabel: [base.rowTitle, base.detail, currentLabel]
              .filter(Boolean)
              .join(", "),
          }
        : base;
    if (status !== "stale") return labelled;
    const stale = t("adafin.downloads.status.stale");
    return {
      ...labelled,
      statusLabel: labelled.statusLabel
        ? `${labelled.statusLabel} · ${stale}`
        : stale,
      accessibilityLabel: `${labelled.accessibilityLabel}, ${stale}`,
    };
  }, [
    chapter,
    series,
    cardOptions,
    record?.copy,
    status,
    t,
    current,
    currentLabel,
  ]);

  return (
    <UnitRow
      unit={unit}
      current={current}
      onPress={() => onOpen(chapter.id)}
      onLongPress={() => onMenu(seriesRef, chapter)}
      trailing={
        <ChapterDownloadControl
          bookId={chapter.id}
          onPress={() => onMenu(seriesRef, chapter)}
        />
      }
    />
  );
});

/**
 * A chapter's download control. It alone follows the engine's pages, so a
 * page landing redraws one ring, not every row's artwork.
 */
export function ChapterDownloadControl({
  bookId,
  onPress,
}: {
  bookId: string;
  onPress: () => void;
}) {
  const record = useDownloadRecord(bookId);
  const { blocker, progress } = useDownloadEngineState();
  const control = chapterControl(
    downloadStatus(record),
    blocker,
    progress(bookId),
  );
  return (
    <DownloadControl
      status={control.status}
      progress={control.progress}
      onPress={onPress}
    />
  );
}
