import type { Api } from "@jellyfin/sdk";
import type { TFunction } from "i18next";
import { FilterButton } from "@/components/filters/FilterButton";
import { SortButton } from "@/components/filters/SortButton";
import type {
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
} from "@/utils/atoms/filters";
import type { FilterChip } from "./FilterChipBar";
import { fetchFilterValues } from "./library/filterValues";

interface Picks {
  values: string[];
  set: (values: string[]) => void;
}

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
  // Only to clear one that an older version saved with the library.
  ...(tags.values.length > 0
    ? [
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
      ]
    : []),
];

export const sortChip = ({
  sortOptions,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
}: {
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption[];
  setSortBy: (sortBy: SortByOption[]) => void;
  sortOrder: SortOrderOption[];
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
}): FilterChip => ({
  key: "sort",
  component: (
    <SortButton
      options={sortOptions}
      sortBy={sortBy[0]}
      sortOrder={sortOrder[0]}
      onChange={(by, order) => {
        setSortBy([by]);
        setSortOrder([order]);
      }}
    />
  ),
});
