import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { TFunction } from "i18next";
import { MUSIC_MOSAIC_TILES } from "@/constants/Music";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { runtime, ticksToMinutes } from "@/utils/media/format";

export const artistLine = (
  item: Pick<BaseItemDto, "Artists" | "AlbumArtist"> | null | undefined,
): string => item?.Artists?.join(", ") || item?.AlbumArtist || "";

/** Who made an album: its own artist first, not every guest on it. */
export const albumArtistLine = (
  album: Pick<BaseItemDto, "Artists" | "AlbumArtist"> | null | undefined,
): string => album?.AlbumArtist || album?.Artists?.join(", ") || "";

/** "48 min", or nothing while no track says how long it is. */
export const totalRuntime = (
  t: TFunction,
  tracks: readonly BaseItemDto[] | undefined,
): string => {
  const ticks = (tracks ?? []).reduce(
    (sum, track) => sum + (track.RunTimeTicks || 0),
    0,
  );
  return ticks > 0 ? runtime(t, ticksToMinutes(ticks)) : "";
};

export type AlbumRow =
  | { type: "disc"; key: string; disc: number }
  | { type: "track"; key: string; track: BaseItemDto; number: number };

/** An album's rows: its tracks with their own numbers, and a heading per disc once there are two. */
export const albumRows = (
  tracks: readonly BaseItemDto[] | undefined,
): AlbumRow[] => {
  const list = tracks ?? [];
  const discs = new Set(list.map((track) => track.ParentIndexNumber ?? 1));
  const rows: AlbumRow[] = [];
  let disc: number | undefined;
  list.forEach((track, index) => {
    const own = track.ParentIndexNumber ?? 1;
    if (discs.size > 1 && own !== disc) {
      rows.push({ type: "disc", key: `disc-${own}`, disc: own });
      disc = own;
    }
    rows.push({
      type: "track",
      key: track.Id ?? `track-${index}`,
      track,
      number: track.IndexNumber ?? index + 1,
    });
  });
  return rows;
};

/** The first few different covers among a playlist's tracks. */
export const mosaicCovers = (
  api: Api | null | undefined,
  tracks: readonly BaseItemDto[] | undefined,
  tileSize: number,
): string[] => {
  const covers = new Set<string>();
  for (const track of tracks ?? []) {
    const url = getItemImageUrl(api, track, "album", {
      width: tileSize,
      height: tileSize,
    });
    if (url) covers.add(url);
    if (covers.size === MUSIC_MOSAIC_TILES) break;
  }
  return [...covers];
};
