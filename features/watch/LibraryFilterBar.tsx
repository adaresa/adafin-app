import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { FilterButton } from "@/components/filters/FilterButton";
import { OfficialRatingsFilterButton } from "@/components/filters/OfficialRatingsFilterButton";
import { ResetFiltersButton } from "@/components/filters/ResetFiltersButton";
import type {
  FilterByOption,
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
  useFilterOptions,
} from "@/utils/atoms/filters";
import { getLanguageFilterLabel } from "@/utils/jellyfin/languageFilters";
import {
  FilterChipBar,
  parentFilterChips,
  sortChips,
} from "./LibraryFilterChips";
import type { LanguageFilterEntry } from "./library/useLanguageFilterEntries";

interface Props {
  libraryId: string;
  api: Api | null;
  userId: string | undefined;
  collectionType: BaseItemDto["CollectionType"];
  libraryLoaded: boolean;
  t: TFunction;
  selectedGenres: string[];
  setGenres: (genres: string[]) => void;
  selectedYears: string[];
  setYears: (years: string[]) => void;
  selectedTags: string[];
  setTags: (tags: string[]) => void;
  selectedOfficialRatings: string[];
  setOfficialRatings: (ratings: string[]) => void;
  languageFilterEntries: LanguageFilterEntry[];
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption[];
  setSortBy: (sortBy: SortByOption[]) => void;
  sortOrder: SortOrderOption[];
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
  generalFilters: ReturnType<typeof useFilterOptions>;
  filterBy: FilterByOption[];
  setFilter: (filterBy: FilterByOption[]) => void;
}

/** The phone library's filter chips, above its grid. */
export const LibraryFilterBar = ({
  libraryId,
  api,
  userId,
  collectionType,
  libraryLoaded,
  t,
  selectedGenres,
  setGenres,
  selectedYears,
  setYears,
  selectedTags,
  setTags,
  selectedOfficialRatings,
  setOfficialRatings,
  languageFilterEntries,
  sortOptions,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  generalFilters,
  filterBy,
  setFilter,
}: Props) => (
  <FilterChipBar
    items={[
      {
        key: "reset",
        component: <ResetFiltersButton libraryId={libraryId} />,
      },
      ...parentFilterChips({
        id: libraryId,
        api,
        userId,
        t,
        genres: { values: selectedGenres, set: setGenres },
        years: { values: selectedYears, set: setYears },
        tags: { values: selectedTags, set: setTags },
      }),
      {
        key: "officialRatings",
        component: (
          <OfficialRatingsFilterButton
            libraryId={libraryId}
            collectionType={collectionType}
            enabled={libraryLoaded}
            set={setOfficialRatings}
            values={selectedOfficialRatings}
            title={t("library.filters.official_ratings")}
          />
        ),
      },
      ...languageFilterEntries.map((filter) => ({
        key: filter.key,
        component: (
          <FilterButton
            className='mr-1'
            id={libraryId}
            queryKey={filter.key}
            options={filter.options.map((option) => option.value)}
            set={filter.set}
            values={filter.selected}
            title={filter.title}
            renderItemLabel={(item) =>
              getLanguageFilterLabel(filter.options, item)
            }
            multiple
          />
        ),
      })),
      ...sortChips({
        id: libraryId,
        t,
        collectionType,
        sortOptions,
        sortBy,
        setSortBy,
        sortOrder,
        setSortOrder,
      }),
      {
        key: "filterOptions",
        component: (
          <FilterButton
            className='mr-1'
            id={libraryId}
            queryKey='filters'
            queryFn={async () => generalFilters.map((s) => s.key)}
            set={setFilter}
            values={filterBy}
            title={t("library.filters.filter_by")}
            renderItemLabel={(item) =>
              generalFilters.find((i) => i.key === item)?.value || ""
            }
          />
        ),
      },
    ]}
  />
);
