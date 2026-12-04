import { useFocusEffect } from "expo-router";
import { useAtom, useSetAtom } from "jotai";
import { useCallback, useRef } from "react";
import { useLibraryFilters } from "@/hooks/useLibraryFilters";
import {
  audioLanguageFilterAtom,
  audioLanguagePreferenceAtom,
  FilterByOption,
  FilterByPreferenceAtom,
  filterByAtom,
  filterOwnerAtom,
  genreFilterAtom,
  genrePreferenceAtom,
  getFilterByPreference,
  getMultiFilterPreference,
  getSortByPreference,
  getSortOrderPreference,
  officialRatingFilterAtom,
  officialRatingPreferenceAtom,
  SortByOption,
  SortOrderOption,
  sortByAtom,
  sortByPreferenceAtom,
  sortOrderAtom,
  sortOrderPreferenceAtom,
  subtitleLanguageFilterAtom,
  subtitleLanguagePreferenceAtom,
  tagPreferenceAtom,
  tagsFilterAtom,
  yearFilterAtom,
  yearPreferenceAtom,
} from "@/utils/atoms/filters";

/** How a "See All" link asks the library to open. */
export interface LibraryUrlParams {
  sortBy?: string;
  sortOrder?: string;
  filterBy?: string;
}

/**
 * The shared filter atoms and this library's saved picks. The atoms are
 * shared with every other library screen and only hold this library's
 * selection once useLibraryFilterMemory's focus effect has written it, so
 * the query runs on `ownFilters` (hooks/useLibraryFilters.test.tsx).
 */
export const useLibraryFilterAtoms = (libraryId: string) => {
  const [selectedGenres, setSelectedGenres] = useAtom(genreFilterAtom);
  const [selectedOfficialRatings, setSelectedOfficialRatings] = useAtom(
    officialRatingFilterAtom,
  );
  const [selectedYears, setSelectedYears] = useAtom(yearFilterAtom);
  const [selectedTags, setSelectedTags] = useAtom(tagsFilterAtom);
  const [selectedAudioLanguages, setSelectedAudioLanguages] = useAtom(
    audioLanguageFilterAtom,
  );
  const [selectedSubtitleLanguages, setSelectedSubtitleLanguages] = useAtom(
    subtitleLanguageFilterAtom,
  );
  const [sortBy, _setSortBy] = useAtom(sortByAtom);
  const [filterBy, _setFilterBy] = useAtom(filterByAtom);
  const [sortOrder, _setSortOrder] = useAtom(sortOrderAtom);
  const setFilterOwner = useSetAtom(filterOwnerAtom);
  const ownFilters = useLibraryFilters(libraryId);
  const [sortByPreference, setSortByPreference] = useAtom(sortByPreferenceAtom);
  const [filterByPreference, setFilterByPreference] = useAtom(
    FilterByPreferenceAtom,
  );
  const [sortOrderPreference, setOrderByPreference] = useAtom(
    sortOrderPreferenceAtom,
  );
  const [genrePreference, setGenrePreference] = useAtom(genrePreferenceAtom);
  const [officialRatingPreference, setOfficialRatingPreference] = useAtom(
    officialRatingPreferenceAtom,
  );
  const [yearPreference, setYearPreference] = useAtom(yearPreferenceAtom);
  const [tagPreference, setTagPreference] = useAtom(tagPreferenceAtom);
  const [audioLanguagePreference, setAudioLanguagePreference] = useAtom(
    audioLanguagePreferenceAtom,
  );
  const [subtitleLanguagePreference, setSubtitleLanguagePreference] = useAtom(
    subtitleLanguagePreferenceAtom,
  );

  return {
    selectedGenres,
    setSelectedGenres,
    selectedOfficialRatings,
    setSelectedOfficialRatings,
    selectedYears,
    setSelectedYears,
    selectedTags,
    setSelectedTags,
    selectedAudioLanguages,
    setSelectedAudioLanguages,
    selectedSubtitleLanguages,
    setSelectedSubtitleLanguages,
    sortBy,
    _setSortBy,
    filterBy,
    _setFilterBy,
    sortOrder,
    _setSortOrder,
    setFilterOwner,
    ownFilters,
    sortByPreference,
    setSortByPreference,
    filterByPreference,
    setFilterByPreference,
    sortOrderPreference,
    setOrderByPreference,
    genrePreference,
    setGenrePreference,
    officialRatingPreference,
    setOfficialRatingPreference,
    yearPreference,
    setYearPreference,
    tagPreference,
    setTagPreference,
    audioLanguagePreference,
    setAudioLanguagePreference,
    subtitleLanguagePreference,
    setSubtitleLanguagePreference,
  };
};

/**
 * Puts this library's picks into the shared atoms each time it gains the
 * focus, and the setters that save a pick for this library as they set it.
 */
export const useLibraryFilterMemory = (
  libraryId: string,
  searchParams: LibraryUrlParams,
  atoms: ReturnType<typeof useLibraryFilterAtoms>,
) => {
  const {
    setSelectedGenres,
    setSelectedOfficialRatings,
    setSelectedYears,
    setSelectedTags,
    setSelectedAudioLanguages,
    setSelectedSubtitleLanguages,
    _setSortBy,
    _setFilterBy,
    _setSortOrder,
    setFilterOwner,
    sortByPreference,
    setSortByPreference,
    filterByPreference,
    setFilterByPreference,
    sortOrderPreference,
    setOrderByPreference,
    genrePreference,
    setGenrePreference,
    officialRatingPreference,
    setOfficialRatingPreference,
    yearPreference,
    setYearPreference,
    tagPreference,
    setTagPreference,
    audioLanguagePreference,
    setAudioLanguagePreference,
    subtitleLanguagePreference,
    setSubtitleLanguagePreference,
  } = atoms;

  // The "See All" params describe how to open the screen, not a state to
  // hold: they only win on the run that first sees them, so a reset can
  // move away from them.
  const appliedUrlParamsRef = useRef<string | null>(null);

  // On focus rather than on mount: a sibling library mounted on top
  // overwrites the global atoms while the stack keeps this screen mounted.
  useFocusEffect(
    useCallback(() => {
      const urlParamsKey = `${searchParams.sortBy ?? ""}|${
        searchParams.sortOrder ?? ""
      }|${searchParams.filterBy ?? ""}`;
      const urlParamsAreNew = appliedUrlParamsRef.current !== urlParamsKey;
      appliedUrlParamsRef.current = urlParamsKey;

      const urlSortBy = urlParamsAreNew
        ? (searchParams.sortBy as SortByOption | undefined)
        : undefined;
      const urlSortOrder = urlParamsAreNew
        ? (searchParams.sortOrder as SortOrderOption | undefined)
        : undefined;
      const urlFilterBy = urlParamsAreNew
        ? (searchParams.filterBy as FilterByOption | undefined)
        : undefined;

      // Each of the three: URL param, then saved preference, then default.
      if (
        urlSortOrder &&
        Object.values(SortOrderOption).includes(urlSortOrder)
      ) {
        _setSortOrder([urlSortOrder]);
      } else {
        const sop = getSortOrderPreference(libraryId, sortOrderPreference);
        _setSortOrder([sop || SortOrderOption.Ascending]);
      }

      if (urlSortBy && Object.values(SortByOption).includes(urlSortBy)) {
        _setSortBy([urlSortBy]);
      } else {
        const obp = getSortByPreference(libraryId, sortByPreference);
        _setSortBy([obp || SortByOption.SortName]);
      }

      if (urlFilterBy && Object.values(FilterByOption).includes(urlFilterBy)) {
        _setFilterBy([urlFilterBy]);
      } else {
        const fp = getFilterByPreference(libraryId, filterByPreference);
        _setFilterBy(fp ? [fp] : []);
      }

      // The rest have no URL params, only the per-library memory.
      setSelectedGenres(getMultiFilterPreference(libraryId, genrePreference));
      setSelectedOfficialRatings(
        getMultiFilterPreference(libraryId, officialRatingPreference),
      );
      setSelectedYears(getMultiFilterPreference(libraryId, yearPreference));
      setSelectedTags(getMultiFilterPreference(libraryId, tagPreference));
      setSelectedAudioLanguages(
        getMultiFilterPreference(libraryId, audioLanguagePreference),
      );
      setSelectedSubtitleLanguages(
        getMultiFilterPreference(libraryId, subtitleLanguagePreference),
      );

      // Last, and in the same batch: from here on the atoms are this library's.
      setFilterOwner(libraryId);
    }, [
      libraryId,
      sortOrderPreference,
      sortByPreference,
      _setSortOrder,
      _setSortBy,
      filterByPreference,
      _setFilterBy,
      genrePreference,
      officialRatingPreference,
      yearPreference,
      tagPreference,
      audioLanguagePreference,
      subtitleLanguagePreference,
      setSelectedGenres,
      setSelectedOfficialRatings,
      setSelectedYears,
      setSelectedTags,
      setSelectedAudioLanguages,
      setSelectedSubtitleLanguages,
      setFilterOwner,
      searchParams.sortBy,
      searchParams.sortOrder,
      searchParams.filterBy,
    ]),
  );

  const setSortBy = useCallback(
    (sortBy: SortByOption[]) => {
      const sop = getSortByPreference(libraryId, sortByPreference);
      if (sortBy[0] !== sop) {
        setSortByPreference({ ...sortByPreference, [libraryId]: sortBy[0] });
      }
      _setSortBy(sortBy);
    },
    [libraryId, sortByPreference, setSortByPreference, _setSortBy],
  );

  const setSortOrder = useCallback(
    (sortOrder: SortOrderOption[]) => {
      const sop = getSortOrderPreference(libraryId, sortOrderPreference);
      if (sortOrder[0] !== sop) {
        setOrderByPreference({
          ...sortOrderPreference,
          [libraryId]: sortOrder[0],
        });
      }
      _setSortOrder(sortOrder);
    },
    [libraryId, sortOrderPreference, setOrderByPreference, _setSortOrder],
  );

  const setFilter = useCallback(
    (filterBy: FilterByOption[]) => {
      const fp = getFilterByPreference(libraryId, filterByPreference);
      if (filterBy[0] !== fp) {
        setFilterByPreference({
          ...filterByPreference,
          [libraryId]: filterBy[0],
        });
      }
      _setFilterBy(filterBy);
    },
    [libraryId, filterByPreference, setFilterByPreference, _setFilterBy],
  );

  // Save the per-library memory, then set the active atom: a save effect
  // would write the outgoing library's selection onto the incoming one.
  const setGenres = useCallback(
    (genres: string[]) => {
      setGenrePreference({ ...genrePreference, [libraryId]: genres });
      setSelectedGenres(genres);
    },
    [libraryId, genrePreference, setGenrePreference, setSelectedGenres],
  );

  const setYears = useCallback(
    (years: string[]) => {
      setYearPreference({ ...yearPreference, [libraryId]: years });
      setSelectedYears(years);
    },
    [libraryId, yearPreference, setYearPreference, setSelectedYears],
  );

  const setTags = useCallback(
    (tags: string[]) => {
      setTagPreference({ ...tagPreference, [libraryId]: tags });
      setSelectedTags(tags);
    },
    [libraryId, tagPreference, setTagPreference, setSelectedTags],
  );

  // Functional updates, unlike the setters above: the language and rating
  // sheets stay open across picks and keep calling the setter of the render
  // that opened them, so nothing here may be read from that render.
  const setAudioLanguages = useCallback(
    (languages: string[]) => {
      setAudioLanguagePreference((saved) => ({
        ...saved,
        [libraryId]: languages,
      }));
      setSelectedAudioLanguages(languages);
    },
    [libraryId, setAudioLanguagePreference, setSelectedAudioLanguages],
  );

  const setSubtitleLanguages = useCallback(
    (languages: string[]) => {
      setSubtitleLanguagePreference((saved) => ({
        ...saved,
        [libraryId]: languages,
      }));
      setSelectedSubtitleLanguages(languages);
    },
    [libraryId, setSubtitleLanguagePreference, setSelectedSubtitleLanguages],
  );

  const setOfficialRatings = useCallback(
    (ratings: string[]) => {
      setOfficialRatingPreference((saved) => ({
        ...saved,
        [libraryId]: ratings,
      }));
      setSelectedOfficialRatings(ratings);
    },
    [libraryId, setOfficialRatingPreference, setSelectedOfficialRatings],
  );

  return {
    setSortBy,
    setSortOrder,
    setFilter,
    setGenres,
    setYears,
    setTags,
    setAudioLanguages,
    setSubtitleLanguages,
    setOfficialRatings,
  };
};
