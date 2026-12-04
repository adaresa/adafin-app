import type { Api } from "@jellyfin/sdk";
import type { TFunction } from "i18next";
import type { ReactElement } from "react";
import { FlatList } from "react-native";
import { FilterButton } from "@/components/filters/FilterButton";
import {
  type SortByOption,
  type SortOrderOption,
  sortOptionsFor,
  sortOrderOptions,
} from "@/utils/atoms/filters";
import { fetchFilterValues } from "./library/filterValues";

/**
 * The room between the phone list's header and its first row. The filter bar
 * brings it as its own padding; a tab without one has to leave it itself.
 */
export const LIST_HEADER_GAP = 16;

export interface FilterChip {
  key: string;
  component: ReactElement;
}

/** The phone's row of filter chips above a library or collection grid. */
export const FilterChipBar = ({
  items,
  extraData,
}: {
  items: FilterChip[];
  extraData?: unknown;
}) => (
  <FlatList
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={{
      display: "flex",
      paddingHorizontal: 15,
      paddingVertical: LIST_HEADER_GAP,
      flexDirection: "row",
    }}
    extraData={extraData}
    data={items}
    renderItem={({ item }) => item.component}
    keyExtractor={(item) => item.key}
  />
);

interface Picks {
  values: string[];
  set: (values: string[]) => void;
}

/** The genre, year and tag chips, each asking the server for its choices. */
export const parentFilterChips = ({
  id,
  api,
  userId,
  t,
  genres,
  years,
  tags,
}: {
  id: string;
  api: Api | null;
  userId: string | undefined;
  t: TFunction;
  genres: Picks;
  years: Picks;
  tags: Picks;
}): FilterChip[] => [
  {
    key: "genre",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='genreFilter'
        queryFn={async () => {
          if (!api) return null;
          return fetchFilterValues(api, userId, id, "Genres");
        }}
        set={genres.set}
        values={genres.values}
        title={t("library.filters.genres")}
        renderItemLabel={(item) => item.toString()}
      />
    ),
  },
  {
    key: "year",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='yearFilter'
        queryFn={async () => {
          if (!api) return null;
          return fetchFilterValues(api, userId, id, "Years");
        }}
        set={years.set}
        values={years.values}
        title={t("library.filters.years")}
        renderItemLabel={(item) => item.toString()}
      />
    ),
  },
  {
    key: "tags",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='tagsFilter'
        queryFn={async () => {
          if (!api) return null;
          return fetchFilterValues(api, userId, id, "Tags");
        }}
        set={tags.set}
        values={tags.values}
        title={t("library.filters.tags")}
        renderItemLabel={(item) => item.toString()}
      />
    ),
  },
];

/** The sort field and sort order chips. */
export const sortChips = ({
  id,
  t,
  collectionType,
  sortOptions,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
}: {
  id: string;
  t: TFunction;
  collectionType: string | null | undefined;
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption[];
  setSortBy: (sortBy: SortByOption[]) => void;
  sortOrder: SortOrderOption[];
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
}): FilterChip[] => [
  {
    key: "sortBy",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        // The options depend on the type, which can arrive after the button
        // has cached the list for this id.
        queryKey={`sortBy:${collectionType ?? ""}`}
        queryFn={async () => sortOptions.map((s) => s.key)}
        set={setSortBy}
        values={sortBy}
        title={t("library.filters.sort_by")}
        renderItemLabel={(item) =>
          sortOptions.find((i) => i.key === item)?.value || ""
        }
      />
    ),
  },
  {
    key: "sortOrder",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='sortOrder'
        queryFn={async () => sortOrderOptions.map((s) => s.key)}
        set={setSortOrder}
        values={sortOrder}
        title={t("library.filters.sort_order")}
        renderItemLabel={(item) =>
          sortOrderOptions.find((i) => i.key === item)?.value || ""
        }
      />
    ),
  },
];
