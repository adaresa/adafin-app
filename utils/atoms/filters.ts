import {
  type CollectionType,
  ItemFilter,
} from "@jellyfin/sdk/lib/generated-client/models";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { storage } from "../mmkv";
import { useSettings } from "./settings";

export enum SortByOption {
  Default = "Default",
  SortName = "SortName",
  CommunityRating = "CommunityRating",
  CriticRating = "CriticRating",
  DateCreated = "DateCreated",
  DateLastContentAdded = "DateLastContentAdded",
  DatePlayed = "DatePlayed",
  PlayCount = "PlayCount",
  ProductionYear = "ProductionYear",
  Runtime = "Runtime",
  OfficialRating = "OfficialRating",
  PremiereDate = "PremiereDate",
  StartDate = "StartDate",
  AirTime = "AirTime",
  Studio = "Studio",
  IndexNumber = "IndexNumber",
  Random = "Random",
}
// SDK ItemFilter constants, sent as is, so an unknown name does not compile.
export const FilterByOption = {
  IsFavoriteOrLikes: ItemFilter.IsFavoriteOrLikes,
  IsUnplayed: ItemFilter.IsUnplayed,
  IsPlayed: ItemFilter.IsPlayed,
  Likes: ItemFilter.Likes,
  IsFavorite: ItemFilter.IsFavorite,
  IsResumable: ItemFilter.IsResumable,
} as const satisfies Record<string, ItemFilter>;
export type FilterByOption =
  (typeof FilterByOption)[keyof typeof FilterByOption];

// The old favourite-or-liked spelling, still in saved per-library preferences.
const LEGACY_IS_FAVORITE_OR_LIKES = "IsFavoriteOrLiked";

export enum SortOrderOption {
  Ascending = "Ascending",
  Descending = "Descending",
}

export type SortOption = {
  key: SortByOption;
  value: string;
};

export const sortOptions: SortOption[] = [
  { key: SortByOption.Default, value: "Default" },
  { key: SortByOption.SortName, value: "Name" },
  { key: SortByOption.CommunityRating, value: "Rating" },
  { key: SortByOption.CriticRating, value: "Critics' rating" },
  { key: SortByOption.DateCreated, value: "Date added" },
  { key: SortByOption.DatePlayed, value: "Date watched" },
  { key: SortByOption.PlayCount, value: "Times watched" },
  { key: SortByOption.ProductionYear, value: "Year" },
  { key: SortByOption.Runtime, value: "Length" },
  { key: SortByOption.OfficialRating, value: "Age rating" },
  { key: SortByOption.PremiereDate, value: "Release date" },
  { key: SortByOption.StartDate, value: "Start date" },

  { key: SortByOption.AirTime, value: "Air time" },
  { key: SortByOption.Studio, value: "Studio" },
  { key: SortByOption.IndexNumber, value: "Number" },

  { key: SortByOption.Random, value: "Random" },
];

// DateLastContentAdded exists on containers only and means a playlist's last
// addition or a series' newest episode, so each gets its own label.
const withDateLastContentAdded = (
  label: string,
  dateCreatedLabel?: string,
): SortOption[] =>
  sortOptions.flatMap((option) =>
    option.key === SortByOption.DateCreated
      ? [
          dateCreatedLabel ? { ...option, value: dateCreatedLabel } : option,
          { key: SortByOption.DateLastContentAdded, value: label },
        ]
      : [option],
  );

const playlistSortOptions = withDateLastContentAdded("Date playlist updated");
const tvShowSortOptions = withDateLastContentAdded(
  "Latest episode added",
  "Date show added",
);

// Every list is built once, so the result is a stable hook dependency.
export const sortOptionsFor = (
  collectionType: CollectionType | null | undefined,
): SortOption[] => {
  if (collectionType === "playlists") return playlistSortOptions;
  if (collectionType === "tvshows") return tvShowSortOptions;
  return sortOptions;
};

/**
 * What a library can be narrowed to. The app has hearts and no "likes", so
 * "favorite or liked" is offered only where it was picked before.
 */
export const useFilterOptions = (selected: readonly FilterByOption[] = []) => {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const keepsLiked = selected.includes(FilterByOption.IsFavoriteOrLikes);
  // Stable identity: a fresh array rebuilds the library's whole filter bar.
  return useMemo((): { key: FilterByOption; value: string }[] => {
    const options: { key: FilterByOption; value: string }[] = [
      {
        key: FilterByOption.IsUnplayed,
        value: t("library.filters.not_watched"),
      },
      {
        key: FilterByOption.IsResumable,
        value: t("library.filters.in_progress"),
      },
      { key: FilterByOption.IsPlayed, value: t("library.filters.watched") },
      { key: FilterByOption.IsFavorite, value: t("library.filters.favorites") },
    ];
    if (keepsLiked)
      options.push({
        key: FilterByOption.IsFavoriteOrLikes,
        value: t("library.filters.favorites_or_liked"),
      });
    if (settings?.useKefinTweaks)
      options.push({
        key: FilterByOption.Likes,
        value: t("library.filters.watchlist"),
      });
    return options;
  }, [settings?.useKefinTweaks, keepsLiked, t]);
};

export const sortOrderOptions: {
  key: SortOrderOption;
  value: string;
}[] = [
  { key: SortOrderOption.Ascending, value: "Ascending" },
  { key: SortOrderOption.Descending, value: "Descending" },
];

export const genreFilterAtom = atom<string[]>([]);
// Ratings as the server spells them ("PG-13", "TV-MA"), not a normalized scale.
export const officialRatingFilterAtom = atom<string[]>([]);
export const tagsFilterAtom = atom<string[]>([]);
export const yearFilterAtom = atom<string[]>([]);
// Language tags as Filters2 reports them, not display names (Jellyfin 12+).
export const audioLanguageFilterAtom = atom<string[]>([]);
export const subtitleLanguageFilterAtom = atom<string[]>([]);
export const sortByAtom = atom<SortByOption[]>([SortByOption.Default]);
export const sortOrderAtom = atom<SortOrderOption[]>([
  SortOrderOption.Ascending,
]);
export const filterByAtom = atom<FilterByOption[]>([]);

// The filter atoms are shared by every mounted library screen; this names the
// screen they belong to, and useLibraryFilters hands them to that one only.
export const filterOwnerAtom = atom<string | null>(null);

export interface SortPreference {
  [libraryId: string]: SortByOption;
}

export interface SortOrderPreference {
  [libraryId: string]: SortOrderOption;
}

export interface FilterPreference {
  [libraryId: string]: FilterByOption;
}

export interface MultiFilterPreference {
  [libraryId: string]: string[];
}

const defaultSortPreference: SortPreference = {};
const defaultSortOrderPreference: SortOrderPreference = {};
const defaultFilterPreference: FilterPreference = {};
const defaultMultiFilterPreference: MultiFilterPreference = {};

const mmkvStorage = <T>() => ({
  getItem: (key: string, initialValue: T): T => {
    const value = storage.getString(key);
    if (!value) return initialValue;
    try {
      return JSON.parse(value) as T;
    } catch {
      return initialValue;
    }
  },
  setItem: (key: string, value: T) => {
    storage.set(key, JSON.stringify(value));
  },
  removeItem: (key: string) => {
    storage.remove(key);
  },
});

export const sortByPreferenceAtom = atomWithStorage<SortPreference>(
  "sortByPreference",
  defaultSortPreference,
  mmkvStorage<SortPreference>(),
);

// Renames the legacy spelling on read; the next save writes it back fixed.
const filterPreferenceStorage = () => {
  const base = mmkvStorage<FilterPreference>();
  return {
    ...base,
    getItem: (key: string, initialValue: FilterPreference) => {
      const stored: Record<string, string> = base.getItem(key, initialValue);
      const migrated: FilterPreference = {};
      for (const [libraryId, filter] of Object.entries(stored ?? {})) {
        migrated[libraryId] = (
          filter === LEGACY_IS_FAVORITE_OR_LIKES
            ? FilterByOption.IsFavoriteOrLikes
            : filter
        ) as FilterByOption;
      }
      return migrated;
    },
  };
};

export const FilterByPreferenceAtom = atomWithStorage<FilterPreference>(
  "filterByPreference",
  defaultFilterPreference,
  filterPreferenceStorage(),
);

export const sortOrderPreferenceAtom = atomWithStorage<SortOrderPreference>(
  "sortOrderPreference",
  defaultSortOrderPreference,
  mmkvStorage<SortOrderPreference>(),
);

export const genrePreferenceAtom = atomWithStorage<MultiFilterPreference>(
  "genrePreference",
  defaultMultiFilterPreference,
  mmkvStorage<MultiFilterPreference>(),
);

export const officialRatingPreferenceAtom =
  atomWithStorage<MultiFilterPreference>(
    "officialRatingPreference",
    defaultMultiFilterPreference,
    mmkvStorage<MultiFilterPreference>(),
  );

export const yearPreferenceAtom = atomWithStorage<MultiFilterPreference>(
  "yearPreference",
  defaultMultiFilterPreference,
  mmkvStorage<MultiFilterPreference>(),
);

export const tagPreferenceAtom = atomWithStorage<MultiFilterPreference>(
  "tagPreference",
  defaultMultiFilterPreference,
  mmkvStorage<MultiFilterPreference>(),
);

export const audioLanguagePreferenceAtom =
  atomWithStorage<MultiFilterPreference>(
    "audioLanguagePreference",
    defaultMultiFilterPreference,
    mmkvStorage<MultiFilterPreference>(),
  );

export const subtitleLanguagePreferenceAtom =
  atomWithStorage<MultiFilterPreference>(
    "subtitleLanguagePreference",
    defaultMultiFilterPreference,
    mmkvStorage<MultiFilterPreference>(),
  );

export const getSortByPreference = (
  libraryId: string,
  preferences: SortPreference,
) => {
  return preferences?.[libraryId] || null;
};

export const getSortOrderPreference = (
  libraryId: string,
  preferences: SortOrderPreference,
) => {
  return preferences?.[libraryId] || null;
};

export const getFilterByPreference = (
  libraryId: string,
  preferences: FilterPreference,
) => {
  return preferences?.[libraryId] || null;
};

export const getMultiFilterPreference = (
  libraryId: string,
  preferences: MultiFilterPreference,
) => preferences?.[libraryId] ?? [];
