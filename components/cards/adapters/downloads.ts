import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { storage } from "@/utils/mmkv";
import { type CardData, cardSubtitle, itemProgressFraction } from "../CardData";

/** Downloaded artwork is raw base64 in MMKV; a hostless data URI passes ServerImage untouched. */
const localArtwork = (id?: string | null): string | undefined => {
  if (!id) return undefined;
  const base64 = storage.getString(id);
  return base64 ? `data:image/jpeg;base64,${base64}` : undefined;
};

/** Not `buildItemCards`: that needs an API and builds server URLs. Labels still use `cardSubtitle`. */
export function buildDownloadedCards(items: BaseItemDto[]): CardData[] {
  return items.flatMap((item) => {
    if (!item.Id) return [];
    return [
      {
        id: item.Id,
        title: item.Name ?? "",
        subtitle: cardSubtitle(item),
        imageUrl: localArtwork(item.Id),
        progress: itemProgressFraction(item),
      },
    ];
  });
}

/** One card per series, badged with its local episode count; the id is the series id. */
export function buildSeriesGroupCards(groups: BaseItemDto[][]): CardData[] {
  return groups.flatMap((episodes) => {
    const first = episodes[0];
    const seriesId = first?.SeriesId;
    if (!seriesId) return [];
    return [
      {
        id: seriesId,
        title: first.SeriesName ?? "",
        subtitle: first.ProductionYear ? String(first.ProductionYear) : null,
        imageUrl: localArtwork(seriesId),
        badgeLabel: String(episodes.length),
      },
    ];
  });
}
