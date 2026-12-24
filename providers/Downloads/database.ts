import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Paths } from "expo-file-system";
import { Platform } from "react-native";
import { storage } from "@/utils/mmkv";
import type { DownloadedItem, DownloadsDatabase } from "./types";
import { rebaseOntoDocuments } from "./utils";

const DOWNLOADS_DATABASE_KEY = "downloads.v2.json";

// Caches of the parsed database, its flattened items and an id index. A save
// clears the two derived ones.
let cachedDb: DownloadsDatabase | null = null;
let cachedItems: DownloadedItem[] | null = null;
let itemIndex: Map<string, DownloadedItem> | null = null;

/**
 * Points every stored local file of an item at the current Documents directory: an iOS app
 * update can move the app's container. Android's never moves. Mutates and returns the item.
 */
function withCurrentDocumentPaths(
  item: DownloadedItem,
  documents: string,
): DownloadedItem {
  if (Platform.OS !== "ios") return item;
  if (typeof item.videoFilePath === "string") {
    item.videoFilePath = rebaseOntoDocuments(item.videoFilePath, documents);
  }
  if (typeof item.trickPlayData?.path === "string") {
    item.trickPlayData.path = rebaseOntoDocuments(
      item.trickPlayData.path,
      documents,
    );
  }
  const streams = item.mediaSource?.MediaStreams;
  for (const stream of Array.isArray(streams) ? streams : []) {
    if (typeof stream?.DeliveryUrl === "string") {
      stream.DeliveryUrl = rebaseOntoDocuments(stream.DeliveryUrl, documents);
    }
  }
  return item;
}

/**
 * Labels the subtitles inside an original file as embedded. Older downloads kept the labels of
 * the stream the server planned: image ones "Encode", never selectable offline, and text ones
 * "External". The player finds a container track by counting the Embed streams, so all of them
 * have to be one. Left alone: a file beside the source (IsExternal), a record that never said
 * whether it was transcoded, and one fetched from a TranscodingUrl, as isTranscoded only says
 * the response had no Content-Length. Mutates the item.
 */
function withSubtitlesOfTheOriginal(item: DownloadedItem): void {
  if (
    item.userData?.isTranscoded !== false ||
    item.mediaSource?.TranscodingUrl
  ) {
    return;
  }
  const streams = item.mediaSource?.MediaStreams;
  for (const stream of Array.isArray(streams) ? streams : []) {
    if (
      stream?.Type === "Subtitle" &&
      stream.IsExternal !== true &&
      stream.DeliveryMethod !== "Embed"
    ) {
      stream.DeliveryMethod = "Embed";
      stream.DeliveryUrl = undefined;
    }
  }
}

/**
 * Fills in the sections an older or damaged stored database lacks and drops entries that are
 * not downloads. Mutates and returns the database.
 */
function withAllSections(db: Partial<DownloadsDatabase>): DownloadsDatabase {
  const isObject = (entry: unknown): entry is Record<string, unknown> =>
    !!entry && typeof entry === "object";
  // The lookups index a download by its item's id.
  const isDownload = (entry: unknown) =>
    isObject(entry) && isObject(entry.item);
  const keep = <T>(
    entries: Record<string, T> | undefined,
    test: (entry: unknown) => boolean,
  ) =>
    Object.fromEntries(
      Object.entries(entries ?? {}).filter(([, entry]) => test(entry)),
    ) as Record<string, T>;

  db.movies = keep(db.movies, isDownload);
  db.other = keep(db.other, isDownload);
  db.series = keep(db.series, isObject);
  for (const series of Object.values(db.series)) {
    series.seasons = keep(series.seasons, isObject);
    for (const season of Object.values(series.seasons)) {
      season.episodes = keep(season.episodes, isDownload);
    }
  }
  return db as DownloadsDatabase;
}

function forEachItem(
  db: DownloadsDatabase,
  visit: (item: DownloadedItem) => void,
): void {
  for (const movie of Object.values(db.movies)) visit(movie);
  for (const series of Object.values(db.series)) {
    for (const season of Object.values(series.seasons)) {
      for (const episode of Object.values(season.episodes)) visit(episode);
    }
  }
  for (const item of Object.values(db.other ?? {})) visit(item);
}

/**
 * The cached, shared instance: never mutate it, go through the writers below so the derived
 * caches stay consistent.
 */
export function getDownloadsDatabase(): DownloadsDatabase {
  if (cachedDb !== null) {
    return cachedDb;
  }

  const file = storage.getString(DOWNLOADS_DATABASE_KEY);
  if (file) {
    const db = withAllSections(JSON.parse(file));
    const documents = Paths.document.uri;
    forEachItem(db, (item) => {
      withCurrentDocumentPaths(item, documents);
      withSubtitlesOfTheOriginal(item);
    });
    cachedDb = db;
    return cachedDb;
  }

  const emptyDb = { movies: {}, series: {}, other: {} };
  cachedDb = emptyDb;
  return emptyDb;
}

function saveDownloadsDatabase(db: DownloadsDatabase): void {
  try {
    storage.set(DOWNLOADS_DATABASE_KEY, JSON.stringify(db));
  } catch (error) {
    // The writers already changed the cached copy: read it from storage again, or the next save
    // would write what this one could not.
    cachedDb = null;
    throw error;
  }
  cachedDb = db;
  cachedItems = null;
  itemIndex = null;
}

export function getAllDownloadedItems(): DownloadedItem[] {
  if (cachedItems === null) {
    const items: DownloadedItem[] = [];
    forEachItem(getDownloadsDatabase(), (item) => items.push(item));
    cachedItems = items;
  }
  return cachedItems;
}

export function getDownloadedItemById(id: string): DownloadedItem | undefined {
  if (itemIndex === null) {
    itemIndex = new Map<string, DownloadedItem>();
    for (const item of getAllDownloadedItems()) {
      if (item.item.Id) {
        itemIndex.set(item.item.Id, item);
      }
    }
  }
  return itemIndex.get(id);
}

/** Returns the download it took the place of, if there was one. */
export function addDownloadedItem(
  item: DownloadedItem,
): DownloadedItem | undefined {
  let replaced: DownloadedItem | undefined;
  const db = getDownloadsDatabase();
  const baseItem = item.item;
  // A download that finishes after an update still carries the paths and the labels it was
  // started with.
  withCurrentDocumentPaths(item, Paths.document.uri);
  withSubtitlesOfTheOriginal(item);

  if (baseItem.Type === "Movie" && baseItem.Id) {
    replaced = db.movies[baseItem.Id];
    db.movies[baseItem.Id] = item;
  } else if (
    baseItem.Type === "Episode" &&
    baseItem.SeriesId &&
    baseItem.ParentIndexNumber !== undefined &&
    baseItem.ParentIndexNumber !== null &&
    baseItem.IndexNumber !== undefined &&
    baseItem.IndexNumber !== null
  ) {
    if (!db.series[baseItem.SeriesId]) {
      const seriesInfo: Partial<BaseItemDto> = {
        Id: baseItem.SeriesId,
        Name: baseItem.SeriesName,
        Type: "Series",
      };
      db.series[baseItem.SeriesId] = {
        seriesInfo: seriesInfo as BaseItemDto,
        seasons: {},
      };
    }

    const seasonNumber = baseItem.ParentIndexNumber;
    if (!db.series[baseItem.SeriesId].seasons[seasonNumber]) {
      db.series[baseItem.SeriesId].seasons[seasonNumber] = {
        episodes: {},
      };
    }

    const { episodes } = db.series[baseItem.SeriesId].seasons[seasonNumber];
    replaced = episodes[baseItem.IndexNumber];
    episodes[baseItem.IndexNumber] = item;
  } else if (baseItem.Id) {
    if (!db.other) db.other = {};
    replaced = db.other[baseItem.Id];
    db.other[baseItem.Id] = item;
  }

  saveDownloadsDatabase(db);
  return replaced;
}

/** Returns the removed item, if there was one. */
export function removeDownloadedItem(id: string): DownloadedItem | undefined {
  const db = getDownloadsDatabase();
  let itemToDelete: DownloadedItem | undefined;

  if (db.movies[id]) {
    itemToDelete = db.movies[id];
    delete db.movies[id];
  } else {
    for (const seriesId in db.series) {
      const series = db.series[seriesId];
      for (const seasonNum in series.seasons) {
        const season = series.seasons[seasonNum];
        for (const episodeNum in season.episodes) {
          const episode = season.episodes[episodeNum];
          if (episode.item.Id === id) {
            itemToDelete = episode;
            delete season.episodes[episodeNum];

            if (Object.keys(season.episodes).length === 0) {
              delete series.seasons[seasonNum];
            }

            if (Object.keys(series.seasons).length === 0) {
              delete db.series[seriesId];
            }

            break;
          }
        }
      }
    }

    if (!itemToDelete && db.other?.[id]) {
      itemToDelete = db.other[id];
      delete db.other[id];
    }
  }

  if (itemToDelete) {
    saveDownloadsDatabase(db);
  }

  return itemToDelete;
}

export function updateDownloadedItem(
  _id: string,
  updatedItem: DownloadedItem,
): void {
  const db = getDownloadsDatabase();
  const baseItem = updatedItem.item;

  if (baseItem.Type === "Movie" && baseItem.Id) {
    db.movies[baseItem.Id] = updatedItem;
  } else if (
    baseItem.Type === "Episode" &&
    baseItem.SeriesId &&
    baseItem.ParentIndexNumber !== undefined &&
    baseItem.ParentIndexNumber !== null &&
    baseItem.IndexNumber !== undefined &&
    baseItem.IndexNumber !== null
  ) {
    const seriesId = baseItem.SeriesId;
    const seasonNumber = baseItem.ParentIndexNumber;
    const episodeNumber = baseItem.IndexNumber;

    if (db.series[seriesId]?.seasons[seasonNumber]?.episodes[episodeNumber]) {
      db.series[seriesId].seasons[seasonNumber].episodes[episodeNumber] =
        updatedItem;
    }
  } else if (baseItem.Id && db.other?.[baseItem.Id]) {
    db.other[baseItem.Id] = updatedItem;
  }

  saveDownloadsDatabase(db);
}

export function clearAllDownloadedItems(): void {
  saveDownloadsDatabase({ movies: {}, series: {}, other: {} });
}
