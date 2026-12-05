import {
  type CollectionType,
  ItemFilter,
} from "@jellyfin/sdk/lib/generated-client/models";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useMemo } from "react";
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
  { key: SortByOption.CommunityRating, value: "Community Rating" },
  { key: SortByOption.CriticRating, value: "Critics Rating" },
  { key: SortByOption.DateCreated, value: "Date Added" },
  { key: SortByOption.DatePlayed, value: "Date Played" },
  { key: SortByOption.PlayCount, value: "Play Count" },
  { key: SortByOption.ProductionYear, value: "Production Year" },
  { key: SortByOption.Runtime, value: "Runtime" },
  { key: SortByOption.OfficialRating, value: "Official Rating" },
  { key: SortByOption.PremiereDate, value: "Premiere Date" },
  { key: SortByOption.StartDate, value: "Start Date" },

  { key: SortByOption.AirTime, value: "Air Time" },
  { key: SortByOption.Studio, value: "Studio" },
  { key: SortByOption.IndexNumber, value: "Index Number" },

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

const playlistSortOptions = withDateLastContentAdded("Date Playlist Updated");
const tvShowSortOptions = withDateLastContentAdded(
  "Date Episode Added",
  "Date Show Added",
);

// Every list is built once, so the result is a stable hook dependency.
export const sortOptionsFor = (
  collectionType: CollectionType | null | undefined,
): SortOption[] => {
  if (collectionType === "playlists") return playlistSortOptions;
  if (collectionType === "tvshows") return tvShowSortOptions;
  return sortOptions;
};

export const useFilterOptions = () => {
  const { settings } = useSettings();
  // Stable identity: a fresh array rebuilds the library's whole filter bar.
  return useMemo(
    (): { key: FilterByOption; value: string }[] =>
      settings?.useKefinTweaks
        ? [
            {
              key: FilterByOption.IsFavoriteOrLikes,
              value: "Is Favorite Or Liked",
            },
            { key: FilterByOption.IsUnplayed, value: "Is Unplayed" },
            { key: FilterByOption.IsPlayed, value: "Is Played" },
            { key: FilterByOption.IsFavorite, value: "Is Favorite" },
            { key: FilterByOption.IsResumable, value: "Is Resumable" },
            { key: FilterByOption.Likes, value: "Watchlist" },
          ]
        : [
            {
              key: FilterByOption.IsFavoriteOrLikes,
              value: "Is Favorite Or Liked",
            },
            { key: FilterByOption.IsUnplayed, value: "Is Unplayed" },
            { key: FilterByOption.IsPlayed, value: "Is Played" },
            { key: FilterByOption.IsFavorite, value: "Is Favorite" },
            { key: FilterByOption.IsResumable, value: "Is Resumable" },
          ],
    [settings?.useKefinTweaks],
  );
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
