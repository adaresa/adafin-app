import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Chip } from "@/design/components/Chip";
import { MediaType } from "@/features/seerr/types";
import { Endpoints } from "@/features/seerr/useSeerr";
import { FilterSheet } from "./FilterSheet";
import type { GenreMedia } from "./genres";
import { SeerrTitleGrid } from "./SeerrTitleGrid";
import { SortChips } from "./TitleGrid";
import {
  filtered,
  NO_FILTERS,
  TITLE_SORTS,
  type TitleFilters,
  type TitleScope,
  titleQuery,
} from "./titleQuery";

/**
 * Seerr's films or shows, all of them or one genre's, studio's or network's:
 * the orders as chips, and the filters behind one more.
 */
export function SeerrBrowse({
  name,
  media,
  scope,
}: {
  name: string;
  media: GenreMedia;
  scope: TitleScope;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<(typeof TITLE_SORTS)[number]>("popular");
  const [filters, setFilters] = useState<TitleFilters>(NO_FILTERS);
  const [choosing, setChoosing] = useState(false);
  const close = useCallback(() => setChoosing(false), []);
  // By value: the caller's scope is a new object each render.
  const scopeKey = JSON.stringify(scope);
  // Today's date only changes the query once a day.
  const params = useMemo(
    () => titleQuery(media, JSON.parse(scopeKey), sort, filters),
    [media, scopeKey, sort, filters],
  );
  const on = filtered(filters);

  return (
    <SeerrTitleGrid
      name={name}
      source={{
        kind: "discover",
        id: media,
        endpoint:
          media === MediaType.MOVIE
            ? Endpoints.DISCOVER_MOVIES
            : Endpoints.DISCOVER_TV,
        params,
      }}
      chips={
        <SortChips
          sorts={TITLE_SORTS}
          selected={sort}
          label={(value) => t(`adafin.search.genre_sort.${value}`)}
          onSelect={setSort}
        >
          <Chip
            label={t("adafin.search.filter.title")}
            icon='filters'
            selected={on}
            onPress={() => setChoosing(true)}
          />
        </SortChips>
      }
      failedText={t("adafin.search.titles_failed")}
      empty={
        on
          ? {
              title: t("adafin.search.filter.empty"),
              action: {
                label: t("adafin.search.filter.clear"),
                onPress: () => setFilters(NO_FILTERS),
              },
            }
          : undefined
      }
    >
      <FilterSheet
        open={choosing}
        onClose={close}
        filters={filters}
        onChange={setFilters}
      />
    </SeerrTitleGrid>
  );
}
