import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";

/**
 * The server groups new episodes under their show only when they span seasons:
 * one new episode comes as itself, several of one season as that season. Here
 * each of them stands for its show, once.
 */
export const wholeShows = (items: BaseItemDto[]): BaseItemDto[] => {
  const seen = new Set<string>();
  const shows: BaseItemDto[] = [];
  for (const item of items) {
    const title =
      item.Type === "Episode" || item.Type === "Season" ? showOf(item) : item;
    if (!title.Id || seen.has(title.Id)) continue;
    seen.add(title.Id);
    shows.push(title);
  }
  return shows;
};

const showOf = (part: BaseItemDto): BaseItemDto =>
  part.SeriesId
    ? {
        Id: part.SeriesId,
        ServerId: part.ServerId,
        Type: "Series",
        Name: part.SeriesName,
        ImageTags: part.SeriesPrimaryImageTag
          ? { Primary: part.SeriesPrimaryImageTag }
          : {},
        BackdropImageTags: part.ParentBackdropImageTags,
      }
    : part;

/** With the year and the unwatched count, which an episode doesn't carry for its show. */
export const completeShows = async (
  api: Api,
  userId: string | undefined,
  items: BaseItemDto[],
): Promise<BaseItemDto[]> => {
  const ids = items.flatMap((item) =>
    item.Type === "Series" && !item.UserData && item.Id ? [item.Id] : [],
  );
  if (ids.length === 0) return items;
  const known = await getLibraryApi(api)
    .getItems({
      userId,
      ids,
      fields: ["PrimaryImageAspectRatio"],
      imageTypeLimit: 1,
      enableImageTypes: ["Primary", "Backdrop", "Thumb"],
      enableTotalRecordCount: false,
    })
    .then(({ data }) => new Map((data.Items ?? []).map((it) => [it.Id, it])))
    // The names and posters are already there.
    .catch(() => new Map<string | undefined, BaseItemDto>());
  return items.map((item) => known.get(item.Id) ?? item);
};
