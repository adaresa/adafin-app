/**
 * Api 2: the Adafin plugin's manhwa routes over Jellyfin's Books libraries
 * (the plugin's `docs/api.md`, "Manhwa api 2"), with Jellyfin's own sign-in.
 *
 * - Ids are Jellyfin item ids; covers are Jellyfin images.
 * - A chapter is a list of tiles cut from its pages, sized up front, so the
 *   strip lays out before any image arrives. Tile URLs carry the chapter's
 *   version; a 404 means the chapter changed, and its list is asked again.
 * - Pages are 0-based on the wire and 1-based in the app.
 * - Progress is the chapter's Jellyfin user data (`progressSenders.ts`).
 *
 * Read defensively: an entry without an id or title is skipped, a field of
 * the wrong type takes its empty value, unknown fields are ignored.
 */
import type { Api } from "@jellyfin/sdk";
import type { Chapter } from "@/features/manhwa/api/chapters";
import type {
  LibrarySeries,
  ResumeTarget,
} from "@/features/manhwa/api/library";
import { userDataProgressSender } from "@/features/manhwa/progress/progressSenders";
import type { ReaderPage } from "@/features/manhwa/reader/pages";
import { probePage } from "@/features/manhwa/reader/probe";
import { JellyfinManhwaSession } from "@/features/manhwa/session/JellyfinManhwaSession";
import type { ManhwaFeature } from "@/utils/capabilities/parse";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { ManhwaSource } from "./types";

/** The width covers are asked at, in pixels: a grid card on a large phone. */
const COVER_WIDTH_PX = 600;

/** Sorts after every numbered chapter, keeping the server's order. */
const UNNUMBERED_SORT = 1e9;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

/** A 0-based page on the wire, or undefined when it is not one. */
const wirePage = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : undefined;

const dimension = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

const isoTime = (value: unknown): string | undefined => {
  const time = text(value);
  return time && !Number.isNaN(Date.parse(time)) ? time : undefined;
};

/** `{ itemId, tag }` as Jellyfin's Primary image URL; none without a tag. */
export const coverUrl = (api: Api, cover: unknown): string | undefined => {
  if (!isRecord(cover)) return;
  const itemId = text(cover.itemId);
  const tag = text(cover.tag);
  if (!itemId || !tag) return;
  return (
    getItemImageUrl(
      api,
      { Id: itemId, ImageTags: { Primary: tag } },
      "primary",
      {
        width: COVER_WIDTH_PX,
        pixels: true,
      },
    ) ?? undefined
  );
};

const parseResume = (value: unknown): ResumeTarget | null => {
  if (!isRecord(value)) return null;
  const bookId = text(value.chapterId);
  if (!bookId) return null;
  return {
    bookId,
    number: text(value.number),
    page: (wirePage(value.page) ?? 0) + 1,
    pages: count(value.pages),
  };
};

const genres = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((genre): genre is string => typeof genre === "string")
    : [];

const parseSeries = (value: unknown, api: Api): LibrarySeries | undefined => {
  if (!isRecord(value)) return;
  const id = text(value.id);
  const title = text(value.title);
  if (!id || !title) return;
  const lastReadAt = isoTime(value.lastReadAt);
  const newAt = isoTime(value.newAt);
  return {
    id,
    title,
    coverUrl: coverUrl(api, value.cover),
    author: text(value.author),
    status: "",
    genres: genres(value.genres),
    description: text(value.description),
    chapters: count(value.chapters),
    read: count(value.read),
    newChapters: Array.isArray(value.new)
      ? value.new.map(String).filter(Boolean)
      : [],
    ...(lastReadAt ? { lastReadAt } : {}),
    ...(newAt ? { newAt } : {}),
    resume: parseResume(value.resume),
    progressUnavailable: false,
  };
};

/** `GET manhwa/library`. */
export const parseLibrary2 = (body: unknown, api: Api): LibrarySeries[] => {
  const series =
    isRecord(body) && Array.isArray(body.series) ? body.series : [];
  return series
    .map((entry) => parseSeries(entry, api))
    .filter((entry): entry is LibrarySeries => entry !== undefined);
};

const parseChapter = (value: unknown, index: number): Chapter | undefined => {
  if (!isRecord(value)) return;
  const id = text(value.id);
  if (!id) return;
  const number = text(value.number) || text(value.title);
  const numeric = Number.parseFloat(text(value.number));
  const addedAt = isoTime(value.addedAt);
  const readDate = isoTime(value.lastReadAt);
  const page = wirePage(value.page) ?? 0;
  const read = value.read === true;
  const version = text(value.version);
  // Started once it has a time, a position or is finished (as the plugin
  // counts it); never started, it has no progress.
  const started = read || page > 0 || Boolean(readDate);
  return {
    id,
    number,
    numberSort: Number.isFinite(numeric) ? numeric : UNNUMBERED_SORT + index,
    // Source pages, as the tiles' `page` counts them; 0 when not sent.
    pagesCount: count(value.pages),
    ...(version ? { version } : {}),
    ...(addedAt ? { addedAt } : {}),
    ...(started
      ? {
          progress: {
            page: read ? 1 : page + 1,
            completed: read,
            ...(readDate ? { readDate } : {}),
          },
        }
      : {}),
  };
};

/** `GET manhwa/series/{id}`: the chapters, in the server's reading order. */
export const parseSeriesChapters = (body: unknown): Chapter[] => {
  const chapters =
    isRecord(body) && Array.isArray(body.chapters) ? body.chapters : [];
  return chapters
    .map((entry, index) => parseChapter(entry, index))
    .filter((entry): entry is Chapter => entry !== undefined);
};

/**
 * `GET manhwa/chapters/{id}/pages`: one strip image per tile, keeping each
 * tile's index (its `number` - 1) for its URL. A tile without a usable size
 * or page is left out; the others keep their places.
 */
export const parseTiles = (body: unknown): ReaderPage[] => {
  if (!isRecord(body) || !Array.isArray(body.tiles)) return [];
  const version = text(body.version);
  const tiles: ReaderPage[] = [];
  body.tiles.forEach((tile: unknown, index: number) => {
    if (!isRecord(tile)) return;
    const page = wirePage(tile.page);
    const width = dimension(tile.width);
    const height = dimension(tile.height);
    if (page === undefined || !width || !height) return;
    tiles.push({
      number: index + 1,
      page: page + 1,
      ...(version ? { version } : {}),
      fileName: "",
      mediaType: "image/jpeg",
      width,
      height,
    });
  });
  return tiles;
};

const path = (id: string) => encodeURIComponent(id);

export const api2Source = (feature: ManhwaFeature, api: Api): ManhwaSource => {
  const base = feature.baseUrl;
  const jellyfinUrl = api.basePath.replace(/\/+$/, "");
  const pagesUrl = (chapterId: string) =>
    `${base}/chapters/${path(chapterId)}/pages`;
  const fetchLibrary: ManhwaSource["fetchLibrary"] = async (session, signal) =>
    parseLibrary2(
      await session.requestJson(`${base}/library`, { signal }),
      api,
    );
  return {
    key: `2|${base}|${jellyfinUrl}`,
    maxConcurrentRequests: feature.maxConcurrentRequests,
    openSession: (options) =>
      new JellyfinManhwaSession({
        authorization: options.authorization,
        limiter: options.limiter,
        gatewayHeaders: options.gatewayHeaders,
        onAccess: options.onAccess,
        // A profile that sees no series (no Books library of its own) gets
        // no Read tab.
        hasAccess: async (session) => (await fetchLibrary(session)).length > 0,
      }),
    fetchLibrary,
    fetchChapters: async (session, seriesId, signal) =>
      parseSeriesChapters(
        await session.requestJson(`${base}/series/${path(seriesId)}`, {
          signal,
        }),
      ),
    fetchPages: async (session, chapterId, signal) =>
      parseTiles(await session.requestJson(pagesUrl(chapterId), { signal })),
    pagesUrl,
    pageUrl: (chapterId, page) => {
      const tile = `${base}/chapters/${path(chapterId)}/tiles/${page.number - 1}`;
      return page.version
        ? `${tile}?v=${encodeURIComponent(page.version)}`
        : tile;
    },
    probe: (session, url) =>
      probePage((target, init) => session.request(target, init), url),
    sendProgress: (session, entry) =>
      userDataProgressSender(
        (url, init) => session.request(url, init),
        jellyfinUrl,
      )(entry),
  };
};
