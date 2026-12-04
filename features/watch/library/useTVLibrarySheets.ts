import type { TFunction } from "i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type FilterByOption,
  type SortByOption,
  type SortOrderOption,
  type sortOptionsFor,
  sortOrderOptions,
  type useFilterOptions,
} from "@/utils/atoms/filters";
import {
  type TVLibrarySheetGroup,
  type TVLibrarySheetState,
  tvLibrarySheetAtom,
} from "@/utils/atoms/tvLibrarySheet";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { ALPHABET } from "@/utils/jellyfin/alphabetJump";
import { store } from "@/utils/store";
import {
  ALL_OPTION,
  filterSummary,
  optionsWithAll,
  toggled,
} from "./librarySheet";
import type { LanguageFilterEntry } from "./useLanguageFilterEntries";

/** The TV sheets, each opened by the toolbar action of the same name. */
export type TVSheetKind = "filters" | "sort" | "letters";

/**
 * The TV library's filter, sort and letter sheets, so the posters start
 * right under one toolbar row.
 */
export const useTVLibrarySheets = ({
  t,
  tvGenreOptions,
  tvYearOptions,
  tvTagOptions,
  officialRatings,
  selectedGenres,
  selectedYears,
  selectedTags,
  selectedOfficialRatings,
  sortOptions,
  sortBy,
  sortOrder,
  filterBy,
  generalFilters,
  languageFilterEntries,
  setGenres,
  setYears,
  setTags,
  setOfficialRatings,
  setFilter,
  setSortBy,
  setSortOrder,
  hasActiveFilters,
  resetAllFilters,
  jumpLetter,
  jumpTo,
  openSheet,
}: {
  t: TFunction;
  tvGenreOptions: string[] | undefined;
  tvYearOptions: number[] | undefined;
  tvTagOptions: string[] | undefined;
  officialRatings: string[];
  selectedGenres: string[];
  selectedYears: string[];
  selectedTags: string[];
  selectedOfficialRatings: string[];
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption[];
  sortOrder: SortOrderOption[];
  filterBy: FilterByOption[];
  generalFilters: ReturnType<typeof useFilterOptions>;
  languageFilterEntries: LanguageFilterEntry[];
  setGenres: (genres: string[]) => void;
  setYears: (years: string[]) => void;
  setTags: (tags: string[]) => void;
  setOfficialRatings: (ratings: string[]) => void;
  setFilter: (filterBy: FilterByOption[]) => void;
  setSortBy: (sortBy: SortByOption[]) => void;
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
  hasActiveFilters: boolean;
  resetAllFilters: () => void;
  jumpLetter: string | null;
  jumpTo: (letter: string) => void;
  openSheet: (sheet: NonNullable<TVLibrarySheetState>) => void;
}) => {
  const tvGenreFilterOptions = useMemo(
    () =>
      optionsWithAll(t("library.filters.all"), tvGenreOptions, selectedGenres),
    [tvGenreOptions, selectedGenres, t],
  );

  const tvYearFilterOptions = useMemo(
    () =>
      optionsWithAll(t("library.filters.all"), tvYearOptions, selectedYears),
    [tvYearOptions, selectedYears, t],
  );

  const tvTagFilterOptions = useMemo(
    () => optionsWithAll(t("library.filters.all"), tvTagOptions, selectedTags),
    [tvTagOptions, selectedTags, t],
  );

  const tvOfficialRatingFilterOptions = useMemo(
    () =>
      optionsWithAll(
        t("library.filters.all"),
        officialRatings,
        selectedOfficialRatings,
      ),
    [officialRatings, selectedOfficialRatings, t],
  );

  const tvSortByOptions = useMemo(
    (): TVOptionItem<SortByOption>[] =>
      sortOptions.map((option) => ({
        label: option.value,
        value: option.key,
        selected: sortBy[0] === option.key,
      })),
    [sortBy, sortOptions],
  );

  const tvSortOrderOptions = useMemo(
    (): TVOptionItem<SortOrderOption>[] =>
      sortOrderOptions.map((option) => ({
        label: option.value,
        value: option.key,
        selected: sortOrder[0] === option.key,
      })),
    [sortOrder],
  );

  const tvFilterByOptions = useMemo(
    (): TVOptionItem<string>[] => [
      {
        label: t("library.filters.all"),
        value: ALL_OPTION,
        selected: filterBy.length === 0,
      },
      ...generalFilters.map((option) => ({
        label: option.value,
        value: option.key,
        selected: filterBy.includes(option.key),
      })),
    ],
    [filterBy, generalFilters, t],
  );

  const [openTVSheet, setOpenTVSheet] = useState<TVSheetKind | null>(null);
  // The toolbar button a closed sheet hands the focus back to.
  const [tvFocusRequest, setTVFocusRequest] = useState<{
    key: TVSheetKind;
  } | null>(null);

  const tvFilterGroups = useMemo((): TVLibrarySheetGroup[] => {
    const all = t("library.filters.all");
    const labels = {
      all,
      count: (count: number) => t("library.filters.selected_count", { count }),
    };
    const group = (
      key: string,
      label: string,
      options: TVLibrarySheetGroup["options"],
      onSelect: (value: string) => void,
      multi = true,
    ): TVLibrarySheetGroup => ({
      key,
      label,
      options,
      onSelect,
      multi,
      summary: filterSummary(options, labels),
    });
    return [
      group("genres", t("library.filters.genres"), tvGenreFilterOptions, (v) =>
        setGenres(toggled(selectedGenres, v)),
      ),
      group("years", t("library.filters.years"), tvYearFilterOptions, (v) =>
        setYears(toggled(selectedYears, v)),
      ),
      group("tags", t("library.filters.tags"), tvTagFilterOptions, (v) =>
        setTags(toggled(selectedTags, v)),
      ),
      group(
        "officialRatings",
        t("library.filters.official_ratings"),
        tvOfficialRatingFilterOptions,
        (v) => setOfficialRatings(toggled(selectedOfficialRatings, v)),
      ),
      ...languageFilterEntries.map((filter) =>
        group(
          filter.key,
          filter.title,
          [
            {
              label: all,
              value: ALL_OPTION,
              selected: filter.selected.length === 0,
            },
            ...filter.options.map((option) => ({
              ...option,
              selected: filter.selected.includes(option.value),
            })),
          ],
          (v) => filter.set(toggled(filter.selected, v)),
        ),
      ),
      group(
        "filterBy",
        t("library.filters.filter_by"),
        tvFilterByOptions,
        // Through setFilter for "All" too: it also clears what is saved for
        // this library, which the page restores on regaining the focus.
        (v) => setFilter(v === ALL_OPTION ? [] : [v as FilterByOption]),
        false,
      ),
    ];
  }, [
    t,
    tvGenreFilterOptions,
    tvYearFilterOptions,
    tvTagFilterOptions,
    tvOfficialRatingFilterOptions,
    tvFilterByOptions,
    languageFilterEntries,
    selectedGenres,
    selectedYears,
    selectedTags,
    selectedOfficialRatings,
    setGenres,
    setYears,
    setTags,
    setOfficialRatings,
    setFilter,
  ]);

  const buildTVSheet = useCallback(
    (kind: TVSheetKind): NonNullable<TVLibrarySheetState> => {
      const onClose = () => {
        setOpenTVSheet(null);
        setTVFocusRequest({ key: kind });
      };
      const picked = (options: TVLibrarySheetGroup["options"]) =>
        options.find((option) => option.selected)?.label ?? "";
      if (kind === "filters") {
        return {
          title: t("library.filters.title"),
          groups: tvFilterGroups,
          onReset: hasActiveFilters ? resetAllFilters : undefined,
          onClose,
        };
      }
      if (kind === "sort") {
        return {
          title: t("library.sort"),
          groups: [
            {
              key: "sortBy",
              label: t("library.filters.sort_by"),
              summary: picked(tvSortByOptions),
              options: tvSortByOptions,
              onSelect: (v) => setSortBy([v as SortByOption]),
            },
            {
              key: "sortOrder",
              label: t("library.filters.sort_order"),
              summary: picked(tvSortOrderOptions),
              options: tvSortOrderOptions,
              onSelect: (v) => setSortOrder([v as SortOrderOption]),
            },
          ],
          onClose,
        };
      }
      return {
        title: t("library.jump_to_letter"),
        groups: [
          {
            key: "letters",
            label: t("library.jump_to_letter"),
            summary: jumpLetter ?? "",
            compact: true,
            options: ALPHABET.map((letter) => ({
              label: letter,
              value: letter,
              selected: letter === jumpLetter,
            })),
            onSelect: jumpTo,
          },
        ],
        onClose,
      };
    },
    [
      t,
      tvFilterGroups,
      hasActiveFilters,
      resetAllFilters,
      tvSortByOptions,
      tvSortOrderOptions,
      setSortBy,
      setSortOrder,
      jumpLetter,
      jumpTo,
    ],
  );

  // Kept current while it is open, so a pick shows in the sheet at once.
  useEffect(() => {
    if (openTVSheet) store.set(tvLibrarySheetAtom, buildTVSheet(openTVSheet));
  }, [openTVSheet, buildTVSheet]);

  const showTVSheet = useCallback(
    (kind: TVSheetKind) => {
      setOpenTVSheet(kind);
      openSheet(buildTVSheet(kind));
    },
    [openSheet, buildTVSheet],
  );

  return { tvFilterGroups, tvFocusRequest, showTVSheet };
};
