import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSharedValue } from "react-native-reanimated";
import { tide } from "@/design/colors";
import { SearchField } from "@/design/components/SearchField";
import { TideIcon } from "@/design/components/TideIcon";
import { HomeHero } from "@/features/home/HomeHero";
import { HomeRow, HomeRowSkeleton } from "@/features/home/HomeRow";
import { WebCard } from "@/features/home/WebCard";
import { newChapterTime } from "@/features/manhwa/library/newChapters";
import {
  AccessStateView,
  RequestErrorView,
} from "@/features/manhwa/library/StateView";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { CardModel } from "@/utils/media/cardModel";
import { chapterNumbers } from "@/utils/media/format";
import css from "./ReadScreen.module.css";
import { useReadPage } from "./useReadPage";

const NO_IDS: ReadonlySet<string> = new Set();

/** Read in a browser: what is new, where you were, then every series. */
export function ReadScreen() {
  const { t, i18n } = useTranslation();
  const page = useReadPage();
  const { feed, library, access, hero, cardOf } = page;
  const scrollY = useSharedValue(0);
  usePageTitle(t("adafin.shell.read"));

  // One row, newest first: it scrolls sideways, so it needs no groups or See all.
  const newChapters = useMemo<CardModel[]>(
    () =>
      feed.newChapters
        .flatMap((group) => group.entries)
        .filter(({ series }) => !feed.newInSight.has(series.id))
        .map(({ series, newAt }) => ({
          ...cardOf(series),
          subtitle: [
            chapterNumbers(t, series.newChapters),
            newChapterTime(t, newAt, Date.now(), i18n.language),
          ]
            .filter(Boolean)
            .join(" · "),
        })),
    [feed.newChapters, feed.newInSight, cardOf, t, i18n.language],
  );

  if (page.blocked) {
    return (
      <main className={`${css.page} ${css.blocked}`}>
        {page.offline || access.state !== "ready" ? (
          access.state === "connecting" ? (
            <HomeRowSkeleton shape='poster' />
          ) : (
            <AccessStateView
              access={page.offline ? { state: "unavailable" } : access}
              onRetry={page.retryAccess}
              busy={page.retrying}
            />
          )
        ) : (
          <RequestErrorView
            error={library.error}
            onRetry={() => library.refetch()}
            busy={library.isFetching}
          />
        )}
      </main>
    );
  }

  return (
    <main className={`${css.page} ${hero.length > 0 ? "" : css.plain}`}>
      {hero.length > 0 ? (
        <HomeHero
          pages={hero}
          favoriteSeriesIds={NO_IDS}
          onAction={page.actions.run}
          onMenu={page.continueMenu}
          scrollY={scrollY}
        />
      ) : null}
      {page.loading ? (
        <>
          <HomeRowSkeleton shape='poster' />
          <HomeRowSkeleton shape='poster' />
        </>
      ) : (
        <>
          <HomeRow
            title={t("adafin.read.continue_reading")}
            cards={page.continueCards}
            shape='poster'
            onPress={page.openCard}
            onLongPress={page.openContinueMenu}
          />
          <HomeRow
            title={t("adafin.read.new_chapters")}
            cards={newChapters}
            shape='poster'
          />
          <section className={css.all} aria-label={t("adafin.read.all_series")}>
            <header className={css.header}>
              <h2>
                {t("adafin.read.all_series")}
                <span>{page.all.length}</span>
              </h2>
              {page.searchable ? (
                <div className={css.search}>
                  <SearchField
                    value={page.query}
                    onChangeText={page.setQuery}
                    placeholder={t("adafin.manhwa.search_placeholder")}
                    style={{ marginHorizontal: 0 }}
                  />
                </div>
              ) : null}
              {page.all.length > 1 ? (
                <button
                  type='button'
                  className={css.sort}
                  aria-haspopup='menu'
                  onClick={page.chooseSort}
                >
                  {t(`adafin.read.sort_${page.sort}`)}
                  <TideIcon name='chevronDown' size={18} color={tide.text2} />
                </button>
              ) : null}
            </header>
            {page.visible.length > 0 ? (
              <div className={css.grid}>
                {page.visible.map((series) => (
                  <WebCard
                    key={series.id}
                    card={cardOf(series)}
                    shape='poster'
                    fill
                  />
                ))}
              </div>
            ) : (
              <p className={css.empty}>
                {t(
                  page.all.length === 0
                    ? "adafin.manhwa.library_empty"
                    : "adafin.manhwa.no_search_results",
                )}
              </p>
            )}
          </section>
        </>
      )}
    </main>
  );
}
