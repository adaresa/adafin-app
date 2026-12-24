import { memo } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import { WebLink } from "@/features/shell/WebLink";
import {
  type ManhwaCardOptions,
  unitFromManhwaChapter,
} from "@/utils/media/fromManhwa";
import { manhwaReaderHref } from "../navigation";
import css from "./ChapterCell.module.css";

/** One chapter of a series page. No picture: each would be the same cover. */
export const ChapterCell = memo(function ChapterCell({
  chapter,
  series,
  cardOptions,
  onOpen,
  onMenu,
}: {
  chapter: Chapter;
  series: LibrarySeries;
  cardOptions: ManhwaCardOptions;
  onOpen: (bookId: string) => void;
  onMenu: (chapter: Chapter) => void;
}) {
  const { t } = useTranslation();
  const unit = unitFromManhwaChapter(chapter, series, cardOptions);
  const read = unit.status === "finished";
  const fraction = read ? 0 : (unit.progress?.fraction ?? 0);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the right click is a second way to the menu's button
    <div
      className={`${css.cell} ${read ? css.read : ""}`}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(chapter);
      }}
    >
      <WebLink
        href={manhwaReaderHref(series.id, chapter.id)}
        classes={css.link}
        aria-label={unit.accessibilityLabel}
        onPress={() => onOpen(chapter.id)}
      >
        <span className={css.name}>{unit.rowTitle}</span>
        <span className={css.detail}>
          {unit.status === "new" ? (
            <span className={css.fresh}>{unit.statusLabel}</span>
          ) : null}
          {unit.status === "inProgress" ? unit.statusLabel : unit.detail}
        </span>
        {fraction > 0 ? (
          <span className={css.track}>
            <span style={{ width: `${fraction * 100}%` }} />
          </span>
        ) : null}
      </WebLink>
      {read ? (
        <span className={css.done}>
          <TideIcon name='check' size={18} color={tide.text3} />
        </span>
      ) : null}
      <button
        type='button'
        className={css.more}
        aria-label={`${t("adafin.detail.more_options")}: ${unit.rowTitle}`}
        onClick={() => onMenu(chapter)}
      >
        <TideIcon name='more' size={20} color={tide.text} />
      </button>
    </div>
  );
});
