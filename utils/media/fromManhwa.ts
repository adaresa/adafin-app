import type { TFunction } from "i18next";
import { aspect } from "@/design/space";
import {
  type Chapter,
  type ChapterStatus,
  chapterStatus,
} from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import {
  manhwaReaderHref,
  manhwaSeriesHref,
} from "@/features/manhwa/library/navigation";
import {
  type CardImage,
  type CardModel,
  type CardProgress,
  clampFraction,
  type UnitModel,
  type UnitStatus,
} from "./cardModel";
import {
  chapterLabel,
  chapterNumbers,
  finishedLabel,
  mediaLabel,
  newBadgeLabel,
  pagesLeft,
  spoken,
} from "./format";

export interface ManhwaCardOptions {
  t: TFunction;
  /** The headers a cover needs (`ManhwaTransport.imageHeaders`). */
  imageHeaders?: (uri: string) => Record<string, string> | undefined;
  /** The request budget a cover's first load waits for (`manhwaLimiter.run`). */
  admit?: CardImage["admit"];
  /** A chapter, or any of a series'. */
  downloaded?: boolean;
}

export type ChapterSeries = Pick<
  LibrarySeries,
  "id" | "title" | "coverUrl" | "newChapters"
>;

const cover = (
  uri: string | undefined,
  options: ManhwaCardOptions,
  shape: "poster" | "wide",
): CardImage => {
  // A cover saved with downloaded chapters is a file: no session, no budget.
  const remote = Boolean(uri) && !uri?.startsWith("file:");
  return {
    uri,
    headers: remote && uri ? options.imageHeaders?.(uri) : undefined,
    aspect: shape === "poster" ? aspect.poster : aspect.landscape,
    // Covers are close to 2:3.
    fit: shape === "poster" ? "fill" : "inset",
    admit: remote ? options.admit : undefined,
  };
};

const pageProgress = (
  t: TFunction,
  where: string,
  page: number,
  pages: number,
): CardProgress => ({
  fraction: pages > 0 ? clampFraction(page / pages) : 0,
  where,
  left:
    page > 0 && pages > 0
      ? // A finished chapter with nothing known after it: "Read",
        // not "0 pages left".
        page >= pages
        ? t("adafin.media.read")
        : pagesLeft(t, pages - page)
      : t("adafin.media.next_up"),
});

export const fromManhwaSeries = (
  series: LibrarySeries,
  options: ManhwaCardOptions,
): CardModel => {
  const { t } = options;
  const label = mediaLabel(t, "manhwa");
  const newCount = series.newChapters.length;
  const finished = series.chapters > 0 && series.read >= series.chapters;
  const progress: CardProgress | undefined = finished
    ? { fraction: 1, left: finishedLabel(t, "manhwa") }
    : series.resume
      ? pageProgress(
          t,
          chapterLabel(t, series.resume.number),
          series.resume.page,
          series.resume.pages,
        )
      : undefined;
  const subtitle =
    chapterNumbers(t, series.newChapters) ??
    (progress?.where && progress.left
      ? `${progress.where} · ${progress.left}`
      : undefined);

  return {
    id: series.id,
    kind: "manhwa",
    mediaKind: "manhwa",
    mediaLabel: label,
    title: series.title,
    subtitle,
    poster: cover(series.coverUrl, options, "poster"),
    wide: cover(series.coverUrl, options, "wide"),
    progress,
    badges: {
      newCount,
      newLabel: newBadgeLabel(t, newCount),
      downloaded: options.downloaded ?? false,
      finished,
    },
    route: manhwaSeriesHref(series.id),
    accessibilityLabel: spoken(
      series.title,
      label,
      newCount > 0 && newBadgeLabel(t, newCount),
      newCount > 0 && chapterNumbers(t, series.newChapters),
      newCount === 0 && progress?.where,
      newCount === 0 && progress?.left,
      options.downloaded && t("adafin.media.downloaded"),
    ),
  };
};

/** A chapter card for Continue; undefined when the series has nothing to resume. */
export const fromManhwaResume = (
  series: LibrarySeries,
  options: ManhwaCardOptions,
): CardModel | undefined => {
  const { resume } = series;
  if (!resume) return undefined;
  const { t } = options;
  const label = mediaLabel(t, "manhwa");
  const where = chapterLabel(t, resume.number);
  const progress = pageProgress(t, where, resume.page, resume.pages);
  const newCount = series.newChapters.length;
  return {
    id: resume.bookId,
    kind: "chapter",
    mediaKind: "manhwa",
    mediaLabel: label,
    title: series.title,
    subtitle: where,
    poster: cover(series.coverUrl, options, "poster"),
    wide: cover(series.coverUrl, options, "wide"),
    progress,
    badges: {
      newCount,
      newLabel: newBadgeLabel(t, newCount),
      downloaded: options.downloaded ?? false,
      finished: false,
    },
    route: manhwaReaderHref(series.id, resume.bookId, resume.page || undefined),
    accessibilityLabel: spoken(
      series.title,
      label,
      where,
      progress.left,
      newCount > 0 && newBadgeLabel(t, newCount),
      options.downloaded && t("adafin.media.downloaded"),
    ),
  };
};

const UNIT_STATUS: Record<ChapterStatus, UnitStatus> = {
  read: "finished",
  new: "new",
  in_progress: "inProgress",
  unread: "unplayed",
};

export const unitFromManhwaChapter = (
  chapter: Chapter,
  series: ChapterSeries,
  options: ManhwaCardOptions,
): UnitModel => {
  const { t } = options;
  const label = mediaLabel(t, "manhwa");
  const where = chapterLabel(t, chapter.number);
  const status = UNIT_STATUS[chapterStatus(chapter, series.newChapters)];
  const page = chapter.progress?.page ?? 0;
  const pages = chapter.pagesCount;
  const progress: CardProgress | undefined =
    status === "finished"
      ? { fraction: 1, where, left: finishedLabel(t, "manhwa") }
      : status === "inProgress"
        ? pageProgress(t, where, page, pages)
        : undefined;
  const statusLabel =
    status === "new"
      ? t("adafin.media.new")
      : status === "unplayed"
        ? undefined
        : progress?.left;
  const detail =
    pages > 0 ? t("adafin.media.pages_count", { count: pages }) : undefined;
  const downloaded = options.downloaded ?? false;

  return {
    id: chapter.id,
    kind: "chapter",
    mediaKind: "manhwa",
    mediaLabel: label,
    title: series.title,
    subtitle: where,
    poster: cover(series.coverUrl, options, "poster"),
    wide: cover(series.coverUrl, options, "wide"),
    progress,
    badges: {
      newCount: status === "new" ? 1 : 0,
      newLabel: status === "new" ? t("adafin.media.new") : undefined,
      downloaded,
      finished: status === "finished",
    },
    route: manhwaReaderHref(
      series.id,
      chapter.id,
      status === "inProgress" && page > 0 ? page : undefined,
    ),
    accessibilityLabel: spoken(
      where,
      detail,
      statusLabel,
      downloaded && t("adafin.media.downloaded"),
    ),
    rowTitle: where,
    detail,
    status,
    statusLabel,
  };
};
