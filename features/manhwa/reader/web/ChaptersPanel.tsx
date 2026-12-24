import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { withQueuedRead } from "@/features/manhwa/progress/chapterRead";
import { unitFromManhwaChapter } from "@/utils/media/fromManhwa";
import type { ChaptersSheetSource } from "../useReaderChapter";
import css from "./ChaptersPanel.module.css";
import { BarButton } from "./ReaderBars";

export const PANEL_WIDTH = 340;

/** Every chapter, beside the page: reading can go on with it open. */
export function ChaptersPanel({
  source,
  currentId,
  position,
  count,
  onOpen,
  onClose,
}: {
  source: ChaptersSheetSource;
  currentId: string;
  position: number;
  count: number;
  onOpen: (chapter: Chapter) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { chapters, series, cardOptions } = source;
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "center" });
    current.current?.focus({ preventScroll: true });
  }, []);
  // Read as the panel opens: the queue moves while reading.
  const units = useMemo(
    () =>
      chapters.map((chapter) => ({
        chapter,
        unit: unitFromManhwaChapter(
          withQueuedRead(chapter),
          series,
          cardOptions,
        ),
      })),
    [chapters, series, cardOptions],
  );
  return (
    <aside
      className={css.panel}
      style={{ width: PANEL_WIDTH }}
      aria-label={t("adafin.reader.chapters")}
    >
      <header className={css.header}>
        <div>
          <h2>{t("adafin.reader.chapters")}</h2>
          <p>{t("adafin.detail.chapters_count", { count: chapters.length })}</p>
        </div>
        <BarButton icon='close' label={t("common.close")} onPress={onClose} />
      </header>
      <div className={css.list}>
        {units.map(({ chapter, unit }) => {
          const here = chapter.id === currentId;
          return (
            <button
              key={chapter.id}
              ref={here ? current : undefined}
              type='button'
              className={css.row}
              aria-current={here ? "true" : undefined}
              onClick={() => onOpen(chapter)}
            >
              <span className={unit.status === "finished" ? css.read : ""}>
                {unit.rowTitle}
              </span>
              {here ? (
                <span className={css.here}>
                  {t("adafin.detail.page_of", { page: position, pages: count })}
                </span>
              ) : unit.status === "finished" ? (
                <TideIcon name='check' size={16} color={tide.text3} />
              ) : unit.statusLabel ? (
                <span className={unit.status === "new" ? css.fresh : css.state}>
                  {unit.statusLabel}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
