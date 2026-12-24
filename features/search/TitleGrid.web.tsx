import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Chip } from "@/design/components/Chip";
import { EmptyState } from "@/design/components/EmptyState";
import { usePageTitle } from "@/features/shell/usePageTitle";
import type { TitleGridProps } from "./TitleGrid";
import css from "./TitleGrid.module.css";
import { WebListEnd } from "./WebListEnd";
import { WebPosterGrid, WebPosterGridSkeleton } from "./WebPosterGrid";

export type { TitleGridProps } from "./TitleGrid";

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
  moreFailed,
  onEndReached,
  children,
}: TitleGridProps) {
  const { t } = useTranslation();
  usePageTitle(name);

  return (
    <div className={css.page}>
      <Stack.Screen options={{ headerShown: false }} />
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
      <WebListEnd
        onEnd={cards.length > 0 ? onEndReached : undefined}
        loading={loadingMore}
        failed={moreFailed}
      >
        <WebPosterGridSkeleton rows={1} />
      </WebListEnd>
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
