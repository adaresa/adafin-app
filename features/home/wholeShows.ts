import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * The server groups new episodes under their show only when there are several:
 * a single one comes as itself. Here every episode stands for its show, once.
 */
export const wholeShows = (items: BaseItemDto[]): BaseItemDto[] => {
  const seen = new Set<string>();
  const shows: BaseItemDto[] = [];
  for (const item of items) {
    const title = item.Type === "Episode" ? showOf(item) : item;
    if (!title.Id || seen.has(title.Id)) continue;
    seen.add(title.Id);
    shows.push(title);
  }
  return shows;
};

const showOf = (episode: BaseItemDto): BaseItemDto =>
  episode.SeriesId
    ? {
        Id: episode.SeriesId,
        ServerId: episode.ServerId,
        Type: "Series",
        Name: episode.SeriesName,
        ImageTags: episode.SeriesPrimaryImageTag
          ? { Primary: episode.SeriesPrimaryImageTag }
          : {},
        BackdropImageTags: episode.ParentBackdropImageTags,
      }
    : episode;
