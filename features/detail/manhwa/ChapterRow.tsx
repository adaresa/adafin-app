import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DownloadControl } from "@/design/components/DownloadControl";
import { UnitRow } from "@/design/components/UnitRow";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { downloadStatus } from "@/features/manhwa/downloads/downloadIndex";
import type { SeriesRef } from "@/features/manhwa/downloads/downloads";
import {
  useDownloadEngineState,
  useDownloadRecord,
} from "@/features/manhwa/downloads/useDownloads";
import {
  type ManhwaCardOptions,
  unitFromManhwaChapter,
} from "@/utils/media/fromManhwa";
import { chapterControl } from "./presentation";

// The cover stands in for the thumbnail. A tap opens the chapter, the control its
// download menu, a long press `onLongPress` or else that menu too; `currentLabel` replaces the status of the `current` one.
export const ChapterRow = memo(function ChapterRow({
  chapter,
  series,
  seriesRef,
  cardOptions,
  onOpen,
  onMenu,
  onLongPress = onMenu,
  current,
  currentLabel,
}: {
  chapter: Chapter;
  series: LibrarySeries;
  seriesRef: SeriesRef;
  cardOptions: ManhwaCardOptions;
  onOpen: (bookId: string) => void;
  onMenu: (series: SeriesRef, chapter: Chapter) => void;
  onLongPress?: (series: SeriesRef, chapter: Chapter) => void;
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
      onLongPress={() => onLongPress(seriesRef, chapter)}
      trailing={
        <ChapterDownloadControl
          bookId={chapter.id}
          onPress={() => onMenu(seriesRef, chapter)}
        />
      }
    />
  );
});

// Only this follows the engine's pages, so a page landing redraws one ring, not every row.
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
