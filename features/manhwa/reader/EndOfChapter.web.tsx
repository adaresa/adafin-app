import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { Wave } from "@/design/components/Wave";
import type { EndOfChapterProps } from "./EndOfChapter";
import css from "./EndOfChapter.module.css";

/** Below the last page in a browser: the next chapter, or that there is none. */
export function EndOfChapter({
  end,
  number,
  seriesTitle,
  onNext,
  onBack,
}: EndOfChapterProps) {
  const { t } = useTranslation();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keeps a click here from hiding the bars
    // biome-ignore lint/a11y/useKeyWithClickEvents: same
    <section className={css.end} onClick={(event) => event.stopPropagation()}>
      {number ? (
        <p className={css.eyebrow}>
          {t("adafin.reader.chapter_end", { number })}
        </p>
      ) : null}
      {end.kind === "next" ? (
        <>
          <h2>
            {t("adafin.manhwa.chapter_number", { number: end.chapter.number })}
          </h2>
          {end.chapter.pagesCount > 0 ? (
            <p>
              {t("adafin.media.pages_count", { count: end.chapter.pagesCount })}
            </p>
          ) : null}
          <button
            type='button'
            className={css.primary}
            onClick={() => onNext(end.chapter)}
          >
            <TideIcon name='read' size={22} color={tide.onAccent} />
            {t("adafin.reader.read_chapter", { number: end.chapter.number })}
          </button>
        </>
      ) : null}
      {end.kind === "caught_up" || end.kind === "end_of_downloads" ? (
        <>
          <Wave width={72} />
          <h2>{t("adafin.reader.caught_up_title")}</h2>
          <p>{t("adafin.reader.caught_up_message")}</p>
        </>
      ) : null}
      <button type='button' className={css.back} onClick={onBack}>
        {t("adafin.reader.back_to_title", {
          title: seriesTitle ?? t("adafin.manhwa.library"),
        })}
      </button>
    </section>
  );
}
