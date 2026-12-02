/**
 * The server's Home feeds (design brief §7.2, milestone S1), read into the
 * same entries the device's merge makes, so the screen does not change when a
 * server starts offering them.
 *
 * The contract is a draft until S1 is built; the app reads it defensively, as
 * it reads the library. Both feeds answer
 *
 *   { "entries": [ Entry, ... ] }
 *
 * in the server's order, hides applied, where an Entry is one of
 *
 *   { "kind": "jellyfin", "item": BaseItemDto, "play"?: BaseItemDto,
 *     "nextUp"?: boolean, "activityAt"?: ISO time, "newCount"?: number,
 *     "newAt"?: ISO time }
 *   { "kind": "manhwa", "series": <a series as /manhwa-auth/v1/library has it>,
 *     "activityAt"?: ISO time, "newCount"?: number, "newAt"?: ISO time }
 *
 * Jellyfin items come as Jellyfin gave them to the server, asked as the user
 * (with `UserData` and image tags), so the cards build their images as they
 * do for any item. An entry the app cannot read is skipped.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { parseLibrary } from "@/features/manhwa/api/library";
import {
  type HomeEntry,
  jellyfinTitleKey,
  manhwaTitleKey,
  parseTime,
} from "./feed";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asItem = (value: unknown): BaseItemDto | undefined =>
  isRecord(value) && typeof value.Id === "string" && value.Id
    ? (value as BaseItemDto)
    : undefined;

const time = (value: unknown) =>
  typeof value === "string" ? parseTime(value) : undefined;

const positive = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined;

/**
 * One feed's entries. `feedUrl` resolves the manhwa covers' relative paths,
 * as the library's URL does for the library.
 */
export const parseServerFeed = (
  body: unknown,
  feedUrl: string,
  row: "continue" | "new",
): HomeEntry[] => {
  const raw = isRecord(body) && Array.isArray(body.entries) ? body.entries : [];
  const entries: HomeEntry[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (!isRecord(value)) continue;
    const base = {
      activityAt: time(value.activityAt),
      newCount: positive(value.newCount),
      newAt: time(value.newAt),
    };
    let entry: HomeEntry | undefined;
    if (value.kind === "jellyfin") {
      const item = asItem(value.item);
      if (!item) continue;
      const play =
        asItem(value.play) ?? (row === "continue" ? item : undefined);
      entry = {
        source: "jellyfin",
        key: `jellyfin:${row}:${item.Id}`,
        titleKey: jellyfinTitleKey(item),
        item,
        play,
        nextUp: value.nextUp === true,
        started: row === "continue" || base.activityAt !== undefined,
        ...base,
      };
    } else if (value.kind === "manhwa") {
      const [series] = parseLibrary({ series: [value.series] }, feedUrl);
      if (!series) continue;
      entry = {
        source: "manhwa",
        key: `manhwa:${row}:${series.id}`,
        titleKey: manhwaTitleKey(series),
        series,
        started: Boolean(series.resume && series.lastReadAt),
        ...base,
        newCount: base.newCount ?? (series.newChapters.length || undefined),
      };
    }
    if (!entry || seen.has(entry.key)) continue;
    seen.add(entry.key);
    entries.push(entry);
  }
  return entries;
};
