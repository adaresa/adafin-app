import { Stack } from "expo-router";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { TitleGridProps } from "./TitleGrid";
import css from "./TitleGrid.module.css";
import { WebPosterGrid, WebPosterGridSkeleton } from "./WebPosterGrid";

export type { TitleGridProps } from "./TitleGrid";

/** How far under the window the next page of titles is asked for. */
const AHEAD = "1200px";

/** A page of titles to request in a browser: its name, the orders, and posters. */
export function TitleGrid({
  name,
  cards,
  onPress,
  chips,
  loading,
  failedText,
  onRefresh,
  empty,
  loadingMore,
  onEndReached,
  children,
}: TitleGridProps) {
  const { t } = useTranslation();
  usePageTitle(name);
  const page = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  // A page that ends inside the window asks again: the observer is new after each.
  useEffect(() => {
    if (!onEndReached || !end.current || loading || loadingMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) onEndReached();
      },
      { root: page.current, rootMargin: `0px 0px ${AHEAD}` },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [onEndReached, loading, loadingMore, cards.length]);

  return (
    <div ref={page} className={css.page}>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: "",
        }}
      />
      {name ? <h1 className={css.title}>{name}</h1> : null}
      {chips}
      {cards.length > 0 ? (
        <WebPosterGrid cards={cards} onPress={onPress} />
      ) : loading ? (
        <WebPosterGridSkeleton />
      ) : (
        <div className={css.centre}>
          <EmptyState
            {...(failedText
              ? {
                  title: failedText,
                  action: {
                    label: t("adafin.search.retry"),
                    onPress: onRefresh,
                  },
                }
              : (empty ?? { title: t("adafin.search.genre_empty") }))}
          />
        </div>
      )}
      {loadingMore ? <WebPosterGridSkeleton rows={1} /> : null}
      <div ref={end} />
      {children}
    </div>
  );
}

/** The orders a page of titles comes in, one chosen. */
export function SortChips<T extends string>({
  sorts,
  selected,
  label,
  onSelect,
  children,
}: {
  sorts: readonly T[];
  selected: T;
  label: (sort: T) => string;
  onSelect: (sort: T) => void;
  children?: ReactNode;
}) {
  return (
    <div className={css.chips}>
      {sorts.map((value) => (
        <Chip
          key={value}
          label={label(value)}
          selected={selected === value}
          onPress={() => onSelect(value)}
        />
      ))}
      {children ? <span className={css.divider} /> : null}
      {children}
    </div>
  );
}
