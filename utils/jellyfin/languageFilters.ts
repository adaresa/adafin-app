import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
  NameValuePair,
  QueryFilters,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getFilterApi } from "@jellyfin/sdk/lib/utils/api";
import type { RawAxiosRequestConfig } from "axios";

export interface LanguageFilterOption {
  /** What the server filters on: the language tag stored on the stream. */
  value: string;
  /** What the user reads, already localized by the server. */
  label: string;
}

export interface LanguageFilters {
  audio: LanguageFilterOption[];
  subtitle: LanguageFilterOption[];
}

export const NO_LANGUAGE_FILTERS: LanguageFilters = { audio: [], subtitle: [] };

// SDK 0.13 lacks Jellyfin 12's language lists and parameters; drop this and
// languageFilterRequestOptions() with SDK 1.0.0.
type QueryFiltersWithLanguages = QueryFilters & {
  AudioLanguages?: NameValuePair[] | null;
  SubtitleLanguages?: NameValuePair[] | null;
};

/**
 * The item types to ask Filters2 about, or null for no language filters. The
 * server fills the lists only when the request names video types; the set
 * mirrors jellyfin-web.
 */
export const getLanguageFilterItemTypes = (
  library: Pick<BaseItemDto, "Type" | "CollectionType"> | null | undefined,
): BaseItemKind[] | null => {
  if (!library) return null;
  if (library.CollectionType === "movies") return ["Movie"];
  if (library.CollectionType === "tvshows") return ["Series"];
  // A mixed library; the Type check keeps out a playlist.
  if (library.Type === "CollectionFolder" && !library.CollectionType) {
    return ["Movie", "Series"];
  }
  return null;
};

const toOptions = (
  pairs: NameValuePair[] | null | undefined,
): LanguageFilterOption[] =>
  (pairs ?? []).flatMap((pair) =>
    pair.Value ? [{ value: pair.Value, label: pair.Name || pair.Value }] : [],
  );

export const fetchLanguageFilters = async (
  api: Api,
  request: {
    userId?: string;
    parentId: string;
    includeItemTypes: BaseItemKind[];
  },
): Promise<LanguageFilters> => {
  const response = await getFilterApi(api).getQueryFilters(request);
  const filters: QueryFiltersWithLanguages = response.data ?? {};
  return {
    audio: toOptions(filters.AudioLanguages),
    subtitle: toOptions(filters.SubtitleLanguages),
  };
};

/** Plus any selected language no longer reported, so it can be taken back. */
export const withSelectedLanguages = (
  options: LanguageFilterOption[],
  selected: string[],
): LanguageFilterOption[] => {
  const missing = selected.filter(
    (value) => !options.some((option) => option.value === value),
  );
  if (missing.length === 0) return options;
  return [...options, ...missing.map((value) => ({ value, label: value }))];
};

export const getLanguageFilterLabel = (
  options: LanguageFilterOption[],
  value: string,
) => options.find((option) => option.value === value)?.label ?? value;

/**
 * getItems' second argument: SDK 0.13 drops unknown keys on the request
 * object, while axios appends `params` to the query it built.
 */
export const languageFilterRequestOptions = ({
  audioLanguages,
  subtitleLanguages,
}: {
  audioLanguages: string[];
  subtitleLanguages: string[];
}): RawAxiosRequestConfig | undefined => {
  const params: Record<string, string> = {};
  if (audioLanguages.length > 0) {
    params.audioLanguages = audioLanguages.join(",");
  }
  if (subtitleLanguages.length > 0) {
    params.subtitleLanguages = subtitleLanguages.join(",");
  }
  return Object.keys(params).length > 0 ? { params } : undefined;
};
