import { type Href, useIsFocused, useLocalSearchParams } from "expo-router";
import { Fragment, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { TideIcon } from "@/design/components/TideIcon";
import { aspect } from "@/design/space";
import { HomeRowSkeleton } from "@/features/home/HomeRow";
import { ManhwaAddSection } from "@/features/manhwa/requests/ManhwaAddSection";
import { ManhwaRequestRow } from "@/features/manhwa/requests/ManhwaRequestRow";
import {
  ManhwaGenreShelf,
  ManhwaStartSections,
} from "@/features/manhwa/requests/ManhwaSearchSections";
import { usePageTitle } from "@/features/shell/usePageTitle";
import useRouter from "@/hooks/useAppRouter";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { spoken } from "@/utils/media/format";
import { AddTitlesSection } from "./AddTitlesSection";
import { GenreShelf, GenreShelfSkeleton } from "./GenreShelf";
import type { SearchScope } from "./model";
import { RequestRow } from "./RequestRow";
import { ResultRow } from "./ResultRow";
import rowCss from "./ResultRow.module.css";
import { DISCOVER_TITLES, moreKind, watchDetail } from "./resultRows";
import {
  SEARCH_REQUESTS_HREF,
  searchDiscoverHref,
  searchManhwaSeriesHref,
} from "./routes";
import css from "./SearchScreen.module.css";
import { DiscoverShelf } from "./SearchSections";
import { useSearchPage } from "./useSearchPage";
import { WebPosterGrid, WebPosterGridSkeleton } from "./WebPosterGrid";
import { WebSection, WebShowAll } from "./WebSection";

/** A grid's poster on a sharp screen. */
const IMAGE_WIDTH = 400;
const POSTER_ROWS = 2;
/** Rows before "Show all": three across on a laptop. */
const ROWS_SHOWN = 6;

const SCOPE_LABEL: Record<SearchScope, string> = {
  all: "adafin.search.scope_all",
  movies: "adafin.search.scope_movies",
  shows: "adafin.search.scope_shows",
  manhwa: "adafin.search.scope_manhwa",
};

/** Search in a browser: posters instead of the phone's list, and the search in the address. */
export function SearchScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const page = useSearchPage({
    q,
    imageWidth: IMAGE_WIDTH,
    hideUnrequestable: true,
  });
  const { query, recent, setText, sections } = page;
  usePageTitle(query || t("tabs.search"));

  // Typing goes to the address, in place, so a reload or a link has it; an
  // address that changes by itself (a link, Back) goes to the field.
  const inAddress = useRef(q ?? "");
  useEffect(() => {
    if (!focused || query === inAddress.current) return;
    inAddress.current = query;
    router.setParams({ q: query || undefined });
  }, [focused, query, router]);
  useEffect(() => {
    if ((q ?? "") === inAddress.current) return;
    inAddress.current = q ?? "";
    setText(q ?? "");
  }, [q, setText]);

  const field = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // Ready to type on arrival, unless that would bring up a tablet's keyboard.
  useEffect(() => {
    if (focused && matchMedia("(hover: hover)").matches) {
      field.current?.focus({ preventScroll: true });
    }
  }, [focused]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [query, page.scope]);

  if (!page.ready) return null;

  const more = (key: string, count: number) => (
    <WebShowAll
      label={t("adafin.search.show_all", { count })}
      onPress={() => page.expand(key)}
    />
  );
  const rowsOf = <T,>(key: string, items: T[]) =>
    page.expanded[key] ? items : items.slice(0, ROWS_SHOWN);
  const { watchRows, readRows, episodeRows, moreRows, addRows } = page;

  // Recent searches are one line here: they don't fill the page.
  const blank =
    page.requestRows.length === 0 &&
    !(sections.discover && page.discoverRows.length > 0) &&
    !page.addManhwa;

  const start = (
    <>
      {recent.length > 0 ? (
        <section className={css.recent} aria-label={t("adafin.search.recent")}>
          <h2>{t("adafin.search.recent")}</h2>
          {recent.map((entry) => (
            <span key={entry} className={css.entry}>
              <button type='button' onClick={() => setText(entry)}>
                {entry}
              </button>
              <button
                type='button'
                className={css.remove}
                aria-label={t("adafin.search.remove_recent", { query: entry })}
                onClick={() => page.forget(entry)}
              >
                <TideIcon name='close' size={11} color={tide.text2} />
              </button>
            </span>
          ))}
          <button
            type='button'
            className={css.clearAll}
            onClick={page.forgetAll}
          >
            {t("adafin.search.clear")}
          </button>
        </section>
      ) : null}

      {page.requestRows.length > 0 ? (
        <WebSection
          title={t("adafin.search.your_requests")}
          action={{
            label: t("adafin.design.see_all"),
            onPress: () => router.push(SEARCH_REQUESTS_HREF),
          }}
        >
          <div className={rowCss.rows}>
            {page.requestRows.map((entry) =>
              entry.kind === "seerr" ? (
                <RequestRow
                  key={entry.key}
                  request={entry.request}
                  onOpen={page.openRequest}
                />
              ) : (
                <ManhwaRequestRow
                  key={entry.key}
                  request={entry.request}
                  onOpen={page.openManhwa}
                  onOpenSeries={(id) => page.open(searchManhwaSeriesHref(id))}
                />
              ),
            )}
          </div>
        </WebSection>
      ) : null}

      {page.addManhwa && (page.scope === "manhwa" || !sections.discover) ? (
        <ManhwaStartSections first={false} onOpen={page.openManhwa} />
      ) : null}

      {sections.discover
        ? page.discoverRows.map((row, index) => (
            <Fragment key={row.key}>
              {row.loading ? (
                <HomeRowSkeleton shape='poster' />
              ) : (
                <DiscoverShelf
                  title={DISCOVER_TITLES[row.key](t)}
                  titles={row.titles}
                  mixed={!row.media && !page.onlyMedia}
                  first={false}
                  onOpen={page.openSeerr}
                  onSeeAll={() =>
                    router.push(searchDiscoverHref(row.key, page.onlyMedia))
                  }
                />
              )}
              {/* In the phone's order: genres under the first row, studios and networks under theirs. */}
              {index === 0
                ? page.genreShelves.map((shelf) =>
                    shelf.loading ? (
                      <GenreShelfSkeleton key={shelf.media} />
                    ) : (
                      <GenreShelf
                        key={shelf.media}
                        title={shelf.title}
                        tiles={shelf.tiles}
                        onOpen={shelf.onOpen}
                      />
                    ),
                  )
                : null}
              {index === 0 && page.addManhwa ? <ManhwaGenreShelf /> : null}
              {row.key === "popular_movies" ? (
                <GenreShelf
                  title={t("adafin.search.studios")}
                  {...page.studioShelf}
                />
              ) : null}
              {row.key === "popular_tv" ? (
                <GenreShelf
                  title={t("adafin.search.networks")}
                  {...page.networkShelf}
                />
              ) : null}
            </Fragment>
          ))
        : null}

      {blank ? (
        <div className={css.centre}>
          <EmptyState
            title={t("adafin.search.start_title")}
            message={t(
              page.manhwaVisible
                ? "adafin.search.start_message_all"
                : "adafin.search.start_message",
            )}
          />
        </div>
      ) : null}
    </>
  );

  const results = (
    <>
      {page.failed ? (
        <div className={css.failed}>
          <span>{t("adafin.search.failed")}</span>
          <Button
            variant='secondary'
            label={t("adafin.search.retry")}
            onPress={page.retry}
          />
        </div>
      ) : null}

      {page.libraryCount === 0 && page.waiting ? (
        <div className={css.waiting}>
          <WebPosterGridSkeleton rows={POSTER_ROWS} />
        </div>
      ) : null}

      {watchRows.length > 0 ? (
        <WebSection title={t("adafin.shell.watch")} count={watchRows.length}>
          <WebPosterGrid
            cards={watchRows.map(({ item, card }) => ({
              ...card,
              subtitle: watchDetail(t, item, card),
            }))}
            onPress={(card) => card.route && page.open(card.route)}
            rows={page.expanded.watch ? undefined : POSTER_ROWS}
            more={more("watch", watchRows.length)}
          />
        </WebSection>
      ) : null}

      {readRows.length > 0 ? (
        <WebSection title={t("adafin.shell.read")} count={readRows.length}>
          <WebPosterGrid
            cards={readRows.map(({ series, card }) => ({
              ...card,
              route: searchManhwaSeriesHref(series.id) as Href,
            }))}
            onPress={(card) => card.route && page.open(card.route)}
            rows={page.expanded.read ? undefined : POSTER_ROWS}
            more={more("read", readRows.length)}
          />
        </WebSection>
      ) : null}

      {episodeRows.length > 0 ? (
        <WebSection
          title={t("adafin.search.episodes")}
          count={episodeRows.length}
        >
          <div className={rowCss.rows}>
            {rowsOf("episodes", episodeRows).map(({ item, card }) => (
              <ResultRow
                key={card.id}
                title={item.Name ?? card.title}
                detail={[card.title, card.progress?.where]
                  .filter(Boolean)
                  .join(" · ")}
                image={card.poster}
                href={card.route}
                onPress={() => card.route && page.open(card.route)}
                accessibilityLabel={card.accessibilityLabel}
              />
            ))}
          </div>
          {rowsOf("episodes", episodeRows).length < episodeRows.length
            ? more("episodes", episodeRows.length)
            : null}
        </WebSection>
      ) : null}

      {moreRows.length > 0 ? (
        <WebSection
          title={t("adafin.search.more_in_library")}
          count={moreRows.length}
        >
          <div className={rowCss.rows}>
            {rowsOf("more", moreRows).map((item) => {
              const kind = moreKind(t, item);
              const href = getItemNavigation(item, "(search)") as Href;
              return (
                <ResultRow
                  key={item.Id}
                  title={item.Name ?? ""}
                  detail={kind.label}
                  icon={kind.icon}
                  round={kind.round}
                  image={{
                    uri:
                      getItemImageUrl(page.api, item, "primary", {
                        width: IMAGE_WIDTH,
                      }) ?? undefined,
                    aspect: kind.round ? 1 : aspect.poster,
                    fit: "fill",
                  }}
                  href={href}
                  onPress={() => page.open(href)}
                  accessibilityLabel={spoken(item.Name ?? "", kind.label)}
                />
              );
            })}
          </div>
          {rowsOf("more", moreRows).length < moreRows.length
            ? more("more", moreRows.length)
            : null}
        </WebSection>
      ) : null}

      <AddTitlesSection
        titles={addRows}
        first={page.libraryCount === 0}
        onOpen={page.openSeerr}
      />

      {page.addManhwa ? (
        <ManhwaAddSection
          query={query}
          first={page.libraryCount === 0 && addRows.length === 0}
          onOpen={page.openManhwa}
        />
      ) : null}

      {page.empty ? (
        <div className={css.centre}>
          <EmptyState
            title={t("adafin.search.no_results", { query })}
            message={t(
              sections.addTitles
                ? "adafin.search.no_results_anywhere"
                : "adafin.search.no_results_message",
            )}
          />
        </div>
      ) : null}
    </>
  );

  return (
    <div ref={scroller} className={css.page}>
      <search className={css.top}>
        <div className={css.field}>
          <TideIcon name='search' size={22} color={tide.text2} />
          <input
            ref={field}
            type='text'
            inputMode='search'
            enterKeyHint='search'
            autoComplete='off'
            spellCheck={false}
            value={page.text}
            placeholder={page.placeholder}
            aria-label={page.placeholder}
            data-testid='search-field'
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") page.remember(page.text);
              if (event.key === "Escape") setText("");
            }}
          />
          {page.text ? (
            <button
              type='button'
              className={css.clear}
              aria-label={t("adafin.search.clear")}
              onClick={() => {
                setText("");
                field.current?.focus();
              }}
            >
              <TideIcon name='close' size={15} color={tide.text2} />
            </button>
          ) : null}
        </div>
        {sections.scopes.length > 0 ? (
          <div className={css.scopes}>
            {sections.scopes.map((value) => (
              <Chip
                key={value}
                label={t(SCOPE_LABEL[value])}
                selected={page.scope === value}
                onPress={() => page.setScope(value)}
              />
            ))}
          </div>
        ) : null}
      </search>
      {query === "" ? start : results}
      {page.sheets.seerr}
      {page.sheets.manhwa}
    </div>
  );
}
