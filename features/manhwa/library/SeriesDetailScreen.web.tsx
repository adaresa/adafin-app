import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { SearchField } from "@/design/components/SearchField";
import { TideIcon } from "@/design/components/TideIcon";
import { DetailHero } from "@/features/detail/DetailHero";
import { DetailOverview } from "@/features/detail/DetailOverview";
import { DetailPrimary } from "@/features/detail/DetailPrimary";
import { DetailTop } from "@/features/detail/DetailTop";
import { manhwaMeta, releaseLine } from "@/features/detail/manhwa/presentation";
import { useDetailHeader } from "@/features/detail/useDetailHeader";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import { usePageTitle } from "@/features/shell/usePageTitle";
import { fromManhwaSeries } from "@/utils/media/fromManhwa";
import css from "./SeriesDetailScreen.module.css";
import { AccessStateView, RequestErrorView, StateView } from "./StateView";
import { type SeriesPage, useSeriesPage } from "./useSeriesPage";
import { ChapterCell } from "./web/ChapterCell";
import { datesDiffer } from "./web/chapterDate";

const SKELETON_CHAPTERS = 12;

/** What stands in for a series that can't be shown. */
function NoSeries({ page }: { page: SeriesPage }) {
  const { t } = useTranslation();
  const { access, library, session, offline } = page;
  const connect = () => void session?.exchange();
  if (offline) {
    return (
      <AccessStateView access={{ state: "unavailable" }} onRetry={connect} />
    );
  }
  if (access.state !== "ready" && access.state !== "connecting") {
    return <AccessStateView access={access} onRetry={connect} />;
  }
  if (library.isError) {
    return (
      <RequestErrorView
        error={library.error}
        onRetry={() => library.refetch()}
        busy={library.isFetching}
      />
    );
  }
  if (library.isPending || access.state === "connecting") {
    return <div className={css.loading} aria-hidden />;
  }
  return (
    <StateView
      icon='help-circle-outline'
      title={t("adafin.manhwa.title_gone")}
    />
  );
}

function Chapters({ page }: { page: SeriesPage }) {
  const { t } = useTranslation();
  const { series, chapters, chapterList, marksOf, visibleChapters } = page;
  const { showChapterMenu } = useDownloadActions();
  const onMenu = useCallback(
    (chapter: Chapter) => showChapterMenu(chapter, marksOf(chapter)),
    [showChapterMenu, marksOf],
  );
  const dated = useMemo(() => datesDiffer(chapterList ?? []), [chapterList]);
  if (!series) return null;
  const order = t(
    page.order === "newest"
      ? "adafin.detail.newest_first"
      : "adafin.detail.from_first",
  );
  return (
    <section className={css.chapters} aria-label={t("adafin.manhwa.chapters")}>
      <header className={css.header}>
        <h2>{t("adafin.manhwa.chapters")}</h2>
        {page.searchable ? (
          <div className={css.search}>
            <SearchField
              value={page.query}
              onChangeText={page.setQuery}
              placeholder={t("adafin.manhwa.chapter_search_placeholder")}
              style={{ marginHorizontal: 0 }}
            />
          </div>
        ) : null}
        {chapterList && chapterList.length > 1 ? (
          <button
            type='button'
            className={css.order}
            aria-label={t("adafin.detail.chapter_order", { order })}
            onClick={page.toggleOrder}
          >
            <TideIcon name='sort' size={18} color={tide.text2} />
            {order}
          </button>
        ) : null}
      </header>
      {visibleChapters.length > 0 ? (
        <div className={css.grid}>
          {visibleChapters.map((chapter) => (
            <ChapterCell
              key={chapter.id}
              chapter={chapter}
              series={series}
              cardOptions={page.cardOptions}
              current={chapter.id === page.primary?.target.bookId}
              dated={dated}
              onOpen={page.open}
              onMenu={onMenu}
            />
          ))}
        </div>
      ) : chapters.isPending ? (
        <div className={css.grid} aria-hidden>
          {Array.from({ length: SKELETON_CHAPTERS }, (_, i) => (
            <span key={i} className={css.block} />
          ))}
        </div>
      ) : chapters.isError ? (
        <RequestErrorView
          error={chapters.error}
          onRetry={() => chapters.refetch()}
          busy={chapters.isFetching}
        />
      ) : (
        <p className={css.empty}>
          {t(
            chapterList?.length
              ? "adafin.manhwa.no_chapter_results"
              : "adafin.manhwa.no_chapters",
          )}
        </p>
      )}
    </section>
  );
}

/** A series in a browser: its cover and Read button, then its chapters side by side. */
export const SeriesDetailScreen: React.FC = () => {
  const { t } = useTranslation();
  const page = useSeriesPage();
  const { series, primary, progress } = page;
  useDetailHeader(series?.title);
  usePageTitle(series?.title);
  if (!series) {
    return (
      <main className={`${css.page} ${css.none}`}>
        <NoSeries page={page} />
      </main>
    );
  }
  const card = fromManhwaSeries(series, page.cardOptions);
  return (
    <main className={css.page}>
      <DetailTop
        hero={
          <DetailHero
            poster={card.poster}
            kind='manhwa'
            eyebrow={card.mediaLabel}
            title={series.title}
            meta={manhwaMeta(t, series)}
          />
        }
        primary={
          <DetailPrimary
            label={primary?.label}
            icon='read'
            onPress={
              primary
                ? () => page.open(primary.target.bookId, primary.target.page)
                : undefined
            }
            progressLine={progress?.line}
            progressSide={primary?.side}
            fraction={progress?.fraction}
            release={releaseLine(t, series.newChapters)}
          />
        }
        actions={null}
        overview={<DetailOverview text={series.description} />}
      />
      <Chapters page={page} />
    </main>
  );
};
