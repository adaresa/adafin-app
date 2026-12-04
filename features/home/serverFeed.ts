/**
 * The server's Home feeds: the Adafin plugin's `home/continue` and `home/new`
 * (its `docs/api.md`, "Home feed"), read into the same entries the device's
 * merge makes, so the screen does not change with the source.
 *
 * The server holds the rules: what qualifies for Continue, one card per
 * title, the order, the hides and the manhwa series. The app only reads the
 * entries. Both feeds answer
 *
 *   { "entries": [ Entry, ... ] }
 *
 * in display order, where an Entry is one of
 *
 *   { "kind": "jellyfin", "item": BaseItemDto, "play"?: BaseItemDto,
 *     "nextUp"?: boolean, "activityAt"?: ISO time, "newCount"?: number,
 *     "newAt"?: ISO time }
 *   { "kind": "manhwa", "series": <a series as api 2's manhwa/library has it>,
 *     "activityAt"?: ISO time, "newCount"?: number, "newAt"?: ISO time }
 *
 * Read defensively: an entry the app cannot read is skipped.
 */
import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { HOME_FEED_EXCLUDE_LIMIT } from "@/constants/Home";
import { parseLibrary2 } from "@/features/manhwa/source/api2";
import type { HomeFeature } from "@/utils/capabilities/parse";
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

/** One feed's entries; `api` builds the manhwa covers' image URLs. */
export const parseServerFeed = (
  body: unknown,
  api: Pick<Api, "basePath">,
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
      // In Continue the card is what plays; a new title without one opens
      // its page from the hero.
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
      const [series] = parseLibrary2({ series: [value.series] }, api as Api);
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

/**
 * A feature URL as a path on the signed-in server, for `pluginGet` and
 * `pluginPost`, which only reach that server. Undefined when the URL is
 * elsewhere.
 */
export const pluginPath = (
  basePath: string,
  url: string,
): string | undefined => {
  const base = basePath.replace(/\/+$/, "");
  return url.toLowerCase().startsWith(`${base.toLowerCase()}/`)
    ? url.slice(base.length)
    : undefined;
};

export interface ServerFeedRoutes {
  continuePath: string;
  newPath: string;
}

/**
 * Where Home's Continue and New for you come from: the server's feeds when
 * the capability document offers them on this server and they have not
 * failed this session; undefined, the device's merge.
 */
export const serverFeedRoutes = (
  feature: HomeFeature | undefined,
  basePath: string | undefined,
  fellBack: boolean,
): ServerFeedRoutes | undefined => {
  if (!feature || !basePath || fellBack) return;
  const continuePath = pluginPath(basePath, feature.continueUrl);
  const newPath = pluginPath(basePath, feature.newUrl);
  return continuePath && newPath ? { continuePath, newPath } : undefined;
};

const LIBRARY_ID =
  /^[0-9a-f]{32}$|^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The libraries the user hid in the app, as `excludeLibraries`: the server
 * refuses the whole request for one value that is not an id, or too many.
 */
export const excludeLibrariesParam = (
  hidden: readonly string[],
): string | undefined => {
  const ids = hidden
    // The server refuses the empty id too.
    .filter((id) => LIBRARY_ID.test(id) && /[1-9a-f]/i.test(id))
    .slice(0, HOME_FEED_EXCLUDE_LIMIT);
  return ids.length > 0 ? ids.join(",") : undefined;
};

export interface ServerFeedRows {
  continue: HomeEntry[];
  newForYou: HomeEntry[];
}

/**
 * Both feeds at once, with Jellyfin's own sign-in. The server shares one set
 * of lookups between them when they carry the same `excludeLibraries`.
 */
export const fetchServerFeed = async (
  api: Api,
  routes: ServerFeedRoutes,
  excludeLibraries: string | undefined,
  signal?: AbortSignal,
): Promise<ServerFeedRows> => {
  const config = {
    signal,
    ...(excludeLibraries ? { params: { excludeLibraries } } : {}),
  };
  const [continueBody, newBody] = await Promise.all([
    api.pluginGet<unknown>(routes.continuePath, config),
    api.pluginGet<unknown>(routes.newPath, config),
  ]);
  return {
    continue: parseServerFeed(continueBody.data, api, "continue"),
    newForYou: parseServerFeed(newBody.data, api, "new"),
  };
};
