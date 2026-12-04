import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";
import {
  audioLanguageFilterAtom,
  type FilterByOption,
  filterByAtom,
  filterOwnerAtom,
  genreFilterAtom,
  officialRatingFilterAtom,
  type SortByOption,
  type SortOrderOption,
  sortByAtom,
  sortOrderAtom,
  subtitleLanguageFilterAtom,
  tagsFilterAtom,
  yearFilterAtom,
} from "@/utils/atoms/filters";

export interface LibraryFilters {
  genres: string[];
  officialRatings: string[];
  years: string[];
  tags: string[];
  audioLanguages: string[];
  subtitleLanguages: string[];
  sortBy: SortByOption[];
  sortOrder: SortOrderOption[];
  filterBy: FilterByOption[];
}

/**
 * The filters a library or collection screen queries with, or null until it
 * has its own. The filter atoms are global and a screen writes them only in
 * its focus effect, so read directly they hand it the previous library's
 * filters and cost an extra item query. The atoms are followed only while
 * filterOwnerAtom names this screen; the screen sets that in its focus effect
 * and it is cleared here on unmount.
 */
export const useLibraryFilters = (screenId: string): LibraryFilters | null => {
  const owner = useAtomValue(filterOwnerAtom);
  const setOwner = useSetAtom(filterOwnerAtom);
  const genres = useAtomValue(genreFilterAtom);
  const officialRatings = useAtomValue(officialRatingFilterAtom);
  const years = useAtomValue(yearFilterAtom);
  const tags = useAtomValue(tagsFilterAtom);
  const audioLanguages = useAtomValue(audioLanguageFilterAtom);
  const subtitleLanguages = useAtomValue(subtitleLanguageFilterAtom);
  const sortBy = useAtomValue(sortByAtom);
  const sortOrder = useAtomValue(sortOrderAtom);
  const filterBy = useAtomValue(filterByAtom);

  const shared = useMemo(
    () => ({
      genres,
      officialRatings,
      years,
      tags,
      audioLanguages,
      subtitleLanguages,
      sortBy,
      sortOrder,
      filterBy,
    }),
    [
      genres,
      officialRatings,
      years,
      tags,
      audioLanguages,
      subtitleLanguages,
      sortBy,
      sortOrder,
      filterBy,
    ],
  );

  const [own, setOwn] = useState<{
    screenId: string;
    filters: LibraryFilters;
  } | null>(null);

  useEffect(
    () => () =>
      // Only its own name: by now another screen may hold the atoms.
      setOwner((current) => (current === screenId ? null : current)),
    [screenId, setOwner],
  );

  // While rendering: an effect would leave one render querying with the
  // selection kept from before.
  if (owner === screenId) {
    if (own?.screenId !== screenId || own.filters !== shared) {
      setOwn({ screenId, filters: shared });
    }
    return shared;
  }

  return own?.screenId === screenId ? own.filters : null;
};
