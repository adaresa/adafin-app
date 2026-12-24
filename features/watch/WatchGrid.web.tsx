import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SortButton } from "@/components/filters/SortButton";
import { Pick, ResetButton } from "@/components/filters/web/Pick";
import { pickedLabel } from "@/components/filters/web/pickedLabel";
import type { MenuItem } from "@/components/menu/web/Menu";
import { EmptyState } from "@/design/components/EmptyState";
import {
  GRID_POSTER_WIDTH,
  WebGrid,
  WebGridSkeleton,
} from "@/features/home/WebGrid";
import { usePageTitle } from "@/features/shell/usePageTitle";
import { FilterChipBar } from "./FilterChipBar";
import { useWatchGrid } from "./useWatchGrid";
import type { WatchGridProps } from "./WatchGrid";
import css from "./WatchGrid.module.css";

const toggled = (values: string[], value: string) =>
  values.includes(value)
    ? values.filter((other) => other !== value)
    : [...values, value];

/** Every title of a library in a browser, with its sort and filters over it. */
export function WatchGrid({ library, bottomInset }: WatchGridProps) {
  const { t } = useTranslation();
  const {
    prefs,
    update,
    resetFilters,
    sortOptions,
    generalFilters,
    filterChoices,
    items,
    cards,
    total,
    filterLabel,
    filtered,
  } = useWatchGrid(library, GRID_POSTER_WIDTH);
  const name = library.Name ?? "";
  usePageTitle(name);

  // A new sort or filter keeps the titles in place, dimmed, until its own arrive.
  const last = useRef({ cards, total });
  const waiting = items.isPending;
  useEffect(() => {
    if (!waiting) last.current = { cards, total };
  }, [waiting, cards, total]);
  const shown = waiting ? last.current : { cards, total };

  const page = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = items;
  const change = (choice: Parameters<typeof update>[0]) => {
    page.current?.scrollTo({ top: 0 });
    update(choice);
  };
  const ticks = (
    values: string[],
    picked: string[],
    set: (next: string[]) => void,
  ): MenuItem[][] => [
    values.map((value) => ({
      key: value,
      label: value,
      checked: picked.includes(value),
      keepOpen: true,
      onSelect: () => set(toggled(picked, value)),
    })),
  ];
  const genres = filterChoices.data?.genres ?? [];
  const years = filterChoices.data?.years ?? [];
  const [watched] = prefs.filterBy;

  return (
    <div ref={page} className={css.page} style={{ paddingBottom: bottomInset }}>
      <header className={css.header}>
        <h1>{name}</h1>
        <p aria-live='polite'>
          {shown.total === undefined
            ? null
            : t("adafin.watch.titles_count", { count: shown.total })}
        </p>
      </header>
      <FilterChipBar
        items={[
          {
            key: "sort",
            component: (
              <SortButton
                options={sortOptions}
                sortBy={prefs.sortBy}
                sortOrder={prefs.sortOrder}
                onChange={(sortBy, sortOrder) => change({ sortBy, sortOrder })}
              />
            ),
          },
          {
            key: "watched",
            component: (
              <Pick
                name={t("library.filters.filter_by")}
                value={watched && filterLabel(watched)}
                chosen={watched !== undefined}
                groups={[
                  generalFilters.map(({ key, value }) => ({
                    key,
                    label: value,
                    checked: key === watched,
                    // The one in use, picked again, is taken off.
                    onSelect: () =>
                      change({ filterBy: key === watched ? [] : [key] }),
                  })),
                ]}
              />
            ),
          },
          {
            key: "genres",
            component:
              genres.length > 0 ? (
                <Pick
                  name={t("library.filters.genres")}
                  value={pickedLabel(t("library.filters.genres"), prefs.genres)}
                  chosen={prefs.genres.length > 0}
                  groups={ticks(genres, prefs.genres, (next) =>
                    change({ genres: next }),
                  )}
                />
              ) : null,
          },
          {
            key: "years",
            component:
              years.length > 0 ? (
                <Pick
                  name={t("library.filters.years")}
                  value={pickedLabel(t("library.filters.years"), prefs.years)}
                  chosen={prefs.years.length > 0}
                  groups={ticks(years, prefs.years, (next) =>
                    change({ years: next }),
                  )}
                />
              ) : null,
          },
          {
            key: "reset",
            // With nothing to show, the message under it has the button.
            component:
              filtered && shown.cards.length > 0 ? (
                <ResetButton
                  onPress={() => {
                    page.current?.scrollTo({ top: 0 });
                    resetFilters();
                  }}
                />
              ) : null,
          },
        ]}
      />
      {shown.cards.length > 0 ? (
        <WebGrid
          cards={shown.cards}
          waiting={waiting}
          failed={items.isFetchNextPageError}
          onEnd={
            hasNextPage
              ? () => {
                  if (!isFetchingNextPage) void fetchNextPage();
                }
              : undefined
          }
        />
      ) : waiting ? (
        <WebGridSkeleton />
      ) : items.isError ? (
        <EmptyState
          title={t("home.oops")}
          message={t("home.error_message")}
          action={{
            label: t("home.retry"),
            onPress: () => void items.refetch(),
          }}
        />
      ) : (
        <EmptyState
          title={t("adafin.watch.grid_empty")}
          action={
            filtered
              ? { label: t("library.filters.reset"), onPress: resetFilters }
              : undefined
          }
        />
      )}
    </div>
  );
}
