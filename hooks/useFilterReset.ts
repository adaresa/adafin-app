import { useAtom } from "jotai";
import { useCallback } from "react";
import {
  audioLanguageFilterAtom,
  audioLanguagePreferenceAtom,
  FilterByPreferenceAtom,
  filterByAtom,
  genreFilterAtom,
  genrePreferenceAtom,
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

/**
 * The library filter bar's reset action and visibility, for the phone and TV
 * bars alike. Also clears the library's saved preferences, which the focus
 * effect would otherwise apply again.
 */
export const useFilterReset = (libraryId: string) => {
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
  const [filterBy, setFilterBy] = useAtom(filterByAtom);
  const [sortBy, setSortBy] = useAtom(sortByAtom);
  const [sortOrder, setSortOrder] = useAtom(sortOrderAtom);
  const [, setSortByPreference] = useAtom(sortByPreferenceAtom);
  const [, setSortOrderPreference] = useAtom(sortOrderPreferenceAtom);
  const [, setFilterByPreference] = useAtom(FilterByPreferenceAtom);
  const [, setGenrePreference] = useAtom(genrePreferenceAtom);
  const [, setOfficialRatingPreference] = useAtom(officialRatingPreferenceAtom);
  const [, setYearPreference] = useAtom(yearPreferenceAtom);
  const [, setTagPreference] = useAtom(tagPreferenceAtom);
  const [, setAudioLanguagePreference] = useAtom(audioLanguagePreferenceAtom);
  const [, setSubtitleLanguagePreference] = useAtom(
    subtitleLanguagePreferenceAtom,
  );

  const hasFilters =
    selectedGenres.length > 0 ||
    selectedOfficialRatings.length > 0 ||
    selectedYears.length > 0 ||
    selectedTags.length > 0 ||
    selectedAudioLanguages.length > 0 ||
    selectedSubtitleLanguages.length > 0 ||
    filterBy.length > 0;
  // SortName / Ascending is what a library opens with.
  const hasActiveFilters =
    hasFilters ||
    sortBy[0] !== SortByOption.SortName ||
    sortOrder[0] !== SortOrderOption.Ascending;

  const resetAllFilters = useCallback(() => {
    setSelectedGenres([]);
    setSelectedOfficialRatings([]);
    setSelectedYears([]);
    setSelectedTags([]);
    setSelectedAudioLanguages([]);
    setSelectedSubtitleLanguages([]);
    setFilterBy([]);
    setSortBy([SortByOption.SortName]);
    setSortOrder([SortOrderOption.Ascending]);

    const forget = <T extends Record<string, unknown>>(prev: T): T => {
      const next = { ...prev };
      delete next[libraryId];
      return next;
    };

    setSortByPreference(forget);
    setSortOrderPreference(forget);
    setFilterByPreference(forget);
    setGenrePreference(forget);
    setOfficialRatingPreference(forget);
    setYearPreference(forget);
    setTagPreference(forget);
    setAudioLanguagePreference(forget);
    setSubtitleLanguagePreference(forget);
  }, [
    libraryId,
    setSelectedGenres,
    setSelectedOfficialRatings,
    setSelectedYears,
    setSelectedTags,
    setSelectedAudioLanguages,
    setSelectedSubtitleLanguages,
    setFilterBy,
    setSortBy,
    setSortOrder,
    setSortByPreference,
    setSortOrderPreference,
    setFilterByPreference,
    setGenrePreference,
    setOfficialRatingPreference,
    setYearPreference,
    setTagPreference,
    setAudioLanguagePreference,
    setSubtitleLanguagePreference,
  ]);

  return { hasFilters, hasActiveFilters, resetAllFilters };
};
