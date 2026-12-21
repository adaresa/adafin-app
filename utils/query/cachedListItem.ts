import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { QueryClient } from "@tanstack/react-query";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** The entries of a list answer: a plain array, `{ items }`, `{ Items }` or pages of them. */
const entriesOf = (data: unknown): unknown[] => {
  if (Array.isArray(data)) return data;
  if (!isObject(data)) return [];
  if (Array.isArray(data.pages)) return data.pages.flatMap(entriesOf);
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.Items)) return data.Items;
  return [];
};

const hasImages = (item: BaseItemDto) =>
  Object.keys(item.ImageTags ?? {}).length > 0;

/** What an episode says about its show: enough to head the show's page. */
const seriesFromEpisode = (episode: BaseItemDto): BaseItemDto | undefined => {
  if (!episode.SeriesName || !episode.SeriesPrimaryImageTag) return undefined;
  return {
    Id: episode.SeriesId ?? undefined,
    Name: episode.SeriesName,
    Type: "Series",
    ImageTags: { Primary: episode.SeriesPrimaryImageTag },
    BackdropImageTags:
      episode.ParentBackdropItemId === episode.SeriesId
        ? (episode.ParentBackdropImageTags ?? [])
        : [],
  };
};

/**
 * The item as a list on screen already fetched it (Home, a library grid,
 * Search), so its page draws at once while the full item loads. Films,
 * episodes and shows only; the newest answer wins, for its watched state. For
 * `placeholderData`: a list's item lacks fields such as Overview.
 */
export const cachedListItem = (
  queryClient: QueryClient,
  itemId: string | undefined,
): BaseItemDto | undefined => {
  if (!itemId) return undefined;
  let found: { item: BaseItemDto; at: number } | undefined;
  let episode: BaseItemDto | undefined;
  for (const { state } of queryClient.getQueryCache().getAll()) {
    for (const entry of entriesOf(state.data)) {
      if (!isObject(entry)) continue;
      const item = entry as BaseItemDto;
      if (item.Id === itemId) {
        const drawable =
          (item.Type === "Movie" ||
            item.Type === "Episode" ||
            item.Type === "Series") &&
          Boolean(item.Name) &&
          hasImages(item);
        if (drawable && (!found || state.dataUpdatedAt > found.at)) {
          found = { item, at: state.dataUpdatedAt };
        }
      } else if (item.Type === "Episode" && item.SeriesId === itemId) {
        episode ??= seriesFromEpisode(item) ? item : undefined;
      }
    }
  }
  return found?.item ?? (episode && seriesFromEpisode(episode));
};
