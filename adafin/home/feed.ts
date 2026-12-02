/**
 * Home's rows as data (design brief §2, §3, §7): what Continue, New for you,
 * Recently added and the featured hero hold, and in what order. Pure: no
 * React, no network. Two sources fill the same `HomeFeed`:
 *
 * - the device's merge, below (tier 0–1): Jellyfin's resume, next up and
 *   latest, and the bridge's library, merged by last activity;
 * - a server feed (`features.home`, S1, `serverFeed.ts`), which already holds
 *   the order and the hides and only needs its entries read.
 *
 * The screen only ever sees `HomeFeed`, so swapping the source never touches
 * the UI.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  HOME_CONTINUE_LIMIT,
  HOME_HERO_LIMIT,
  HOME_NEW_LIMIT,
  HOME_NEW_MAX_AGE_DAYS,
  HOME_RECENT_LIMIT,
} from "@/adafin/constants";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";

const DAY_MS = 24 * 60 * 60 * 1000;

/** One title or unit on Home, with what ordering and the hero need. */
export type HomeEntry = JellyfinEntry | ManhwaEntry;

interface EntryBase {
  /** Unique within its row. */
  key: string;
  /** The title it belongs to (a show, a film, a manhwa series): one per row. */
  titleKey: string;
  /** The last time you watched or read this title, ms since the epoch. */
  activityAt?: number;
  /** Units new to you; 0 or absent: none. */
  newCount?: number;
  /** When the newest of them arrived, when known. */
  newAt?: number;
  /**
   * You have watched or read some of it (not only marked it favourite): the
   * hero offers only such titles, since its button resumes.
   */
  started?: boolean;
}

export interface JellyfinEntry extends EntryBase {
  source: "jellyfin";
  /** What the card shows: a movie, an episode, or a series (Latest's group). */
  item: BaseItemDto;
  /** An unstarted episode offered as the next one (Next up). */
  nextUp?: boolean;
  /**
   * What Resume or Play starts: the item itself in Continue; for a new
   * episode, the show's episode in progress, else its next up. Absent: the
   * hero opens the title's page instead.
   */
  play?: BaseItemDto;
}

export interface ManhwaEntry extends EntryBase {
  source: "manhwa";
  series: LibrarySeries;
}

/** The featured hero's pages: why each title is there. */
export interface HeroEntry {
  entry: HomeEntry;
  reason: "new" | "continue";
}

export interface HomeFeed {
  hero: HeroEntry[];
  continue: HomeEntry[];
  newForYou: HomeEntry[];
  recentlyAdded: HomeEntry[];
}

export const EMPTY_FEED: HomeFeed = {
  hero: [],
  continue: [],
  newForYou: [],
  recentlyAdded: [],
};

/** What the device's merge reads from Jellyfin. */
export interface VideoSources {
  /** Movies and episodes in progress (`/UserItems/Resume`). */
  resume: BaseItemDto[];
  /** The next unstarted episode of each show being watched (`/Shows/NextUp`). */
  nextUp: BaseItemDto[];
  /** Played episodes, newest first: each show's last activity. */
  recentlyPlayed: BaseItemDto[];
  /**
   * Unwatched episodes, newest added first: each alone, or (Jellyfin's
   * `/Items/Latest`, grouped) a series with `ChildCount` new ones.
   */
  latestEpisodes: BaseItemDto[];
  /** Films and episodes added lately, across libraries, newest first. */
  latest: BaseItemDto[];
  /** Shows marked favourite: followed, so their new episodes count (brief §4.4). */
  favoriteSeriesIds: ReadonlySet<string>;
}

/** What the device's merge reads from the bridge; absent without manhwa. */
export interface ManhwaSources {
  series: LibrarySeries[];
}

export const parseTime = (
  value: string | null | undefined,
): number | undefined => {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
};

const later = (a: number | undefined, b: number | undefined) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b);

/** The show an episode or a series item stands for. */
const seriesIdOf = (item: BaseItemDto): string | undefined =>
  item.Type === "Series"
    ? (item.Id ?? undefined)
    : (item.SeriesId ?? undefined);

/** One key per title: an episode counts as its show. */
export const jellyfinTitleKey = (item: BaseItemDto): string =>
  `jellyfin:${seriesIdOf(item) ?? item.Id ?? ""}`;

export const manhwaTitleKey = (series: LibrarySeries): string =>
  `manhwa:${series.id}`;

/**
 * Each show's last activity: the newest play of any of its episodes, in
 * progress or watched. Jellyfin's series records carry no such date.
 */
export const seriesActivity = (
  resume: readonly BaseItemDto[],
  recentlyPlayed: readonly BaseItemDto[],
): Map<string, number> => {
  const activity = new Map<string, number>();
  for (const item of [...resume, ...recentlyPlayed]) {
    const seriesId = item.Type === "Episode" ? item.SeriesId : undefined;
    const at = parseTime(item.UserData?.LastPlayedDate);
    if (!seriesId || at === undefined) continue;
    activity.set(seriesId, later(activity.get(seriesId), at) as number);
  }
  return activity;
};

/** Read to the end with nothing new: nothing to continue. */
const isCaughtUp = (series: LibrarySeries) =>
  series.chapters > 0 &&
  series.read >= series.chapters &&
  series.newChapters.length === 0;

/**
 * Newest activity first; entries with no known time keep their source's
 * order (Jellyfin's next up is already by recency) after the dated ones.
 */
const byActivity = <T extends EntryBase>(entries: T[]): T[] =>
  entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const at = a.entry.activityAt;
      const bt = b.entry.activityAt;
      if (at !== undefined && bt !== undefined && at !== bt) return bt - at;
      if (at === undefined && bt !== undefined) return 1;
      if (bt === undefined && at !== undefined) return -1;
      return a.index - b.index;
    })
    .map(({ entry }) => entry);

const uniqueByTitle = <T extends EntryBase>(entries: T[]): T[] => {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.titleKey)) return false;
    seen.add(entry.titleKey);
    return true;
  });
};

/**
 * Continue (brief §3, §7.1): episodes and films in progress, the next
 * episode of a show whose last one is finished, and manhwa series with a
 * place to resume, newest activity first. One card per title: a show with an
 * episode in progress shows that one rather than its next up.
 */
export const mergeContinue = (
  video: Pick<VideoSources, "resume" | "nextUp" | "recentlyPlayed">,
  manhwa: ManhwaSources | undefined,
  limit = HOME_CONTINUE_LIMIT,
): HomeEntry[] => {
  const activity = seriesActivity(video.resume, video.recentlyPlayed);
  const entries: HomeEntry[] = [];
  for (const item of video.resume) {
    if (!item.Id) continue;
    entries.push({
      source: "jellyfin",
      key: `jellyfin:${item.Id}`,
      titleKey: jellyfinTitleKey(item),
      item,
      play: item,
      activityAt: parseTime(item.UserData?.LastPlayedDate),
    });
  }
  for (const item of video.nextUp) {
    if (!item.Id) continue;
    entries.push({
      source: "jellyfin",
      key: `jellyfin:${item.Id}`,
      titleKey: jellyfinTitleKey(item),
      item,
      play: item,
      nextUp: true,
      activityAt: item.SeriesId ? activity.get(item.SeriesId) : undefined,
    });
  }
  for (const series of manhwa?.series ?? []) {
    const activityAt = parseTime(series.lastReadAt);
    if (!series.resume || activityAt === undefined || isCaughtUp(series)) {
      continue;
    }
    entries.push({
      source: "manhwa",
      key: `manhwa:${series.resume.bookId}`,
      titleKey: manhwaTitleKey(series),
      series,
      activityAt,
    });
  }
  // Ordered before the de-duplication: a resume and a next up of one show
  // share a title, and the first one listed (resume) wins a tie.
  return uniqueByTitle(byActivity(entries)).slice(0, limit);
};

/**
 * New for you (brief §3, §7.1, tier 0–1). Jellyfin has no "following" or
 * "seen" record, so a show counts as followed when you have watched it (it
 * has a last activity or a next up) or marked it favourite, and an episode is
 * new when it arrived after you last watched the show, and within
 * `HOME_NEW_MAX_AGE_DAYS`. Manhwa series bring the bridge's own "N new".
 * One card per title, the titles you were most recently into first.
 */
export const mergeNewForYou = (
  video: VideoSources,
  manhwa: ManhwaSources | undefined,
  now: number,
  limit = HOME_NEW_LIMIT,
): HomeEntry[] => {
  const activity = seriesActivity(video.resume, video.recentlyPlayed);
  const oldest = now - HOME_NEW_MAX_AGE_DAYS * DAY_MS;
  const resumeBySeries = new Map<string, BaseItemDto>();
  for (const item of video.resume) {
    if (item.SeriesId && !resumeBySeries.has(item.SeriesId)) {
      resumeBySeries.set(item.SeriesId, item);
    }
  }
  const nextUpBySeries = new Map<string, BaseItemDto>();
  for (const item of video.nextUp) {
    if (item.SeriesId && !nextUpBySeries.has(item.SeriesId)) {
      nextUpBySeries.set(item.SeriesId, item);
    }
  }
  const followed = (seriesId: string) =>
    activity.has(seriesId) ||
    nextUpBySeries.has(seriesId) ||
    video.favoriteSeriesIds.has(seriesId);
  const isNew = (seriesId: string, added: number | undefined) => {
    if (added === undefined || added < oldest) return false;
    const watched = activity.get(seriesId);
    return watched === undefined || added > watched;
  };

  const bySeries = new Map<string, JellyfinEntry>();
  const offer = (
    seriesId: string,
    item: BaseItemDto,
    count: number,
    added: number,
  ) => {
    const before = bySeries.get(seriesId);
    if (before) {
      before.newCount = Math.max(before.newCount ?? 0, count);
      before.newAt = later(before.newAt, added);
      return;
    }
    bySeries.set(seriesId, {
      source: "jellyfin",
      key: `jellyfin:new:${seriesId}`,
      titleKey: `jellyfin:${seriesId}`,
      item,
      play:
        resumeBySeries.get(seriesId) ??
        nextUpBySeries.get(seriesId) ??
        (item.Type === "Episode" ? item : undefined),
      activityAt: activity.get(seriesId),
      newCount: count,
      newAt: added,
      started:
        activity.has(seriesId) ||
        resumeBySeries.has(seriesId) ||
        nextUpBySeries.has(seriesId),
    });
  };

  // The next episode of a show you are watching, when it arrived after you
  // last watched: the card shows that episode.
  for (const item of video.nextUp) {
    const seriesId = item.SeriesId;
    const added = parseTime(item.DateCreated);
    if (!seriesId || added === undefined || !isNew(seriesId, added)) continue;
    offer(seriesId, item, 1, added);
  }
  // Unwatched episodes of followed shows that arrived since you last
  // watched: each counts one, a group its size; the card stays the next up
  // when there is one, else the newest arrival.
  const counted = new Map<
    string,
    { item: BaseItemDto; count: number; added: number }
  >();
  for (const item of video.latestEpisodes) {
    const seriesId = seriesIdOf(item);
    const added = parseTime(item.DateCreated);
    if (!seriesId || added === undefined) continue;
    if (!followed(seriesId) || !isNew(seriesId, added)) continue;
    const size = item.Type === "Series" ? Math.max(1, item.ChildCount ?? 1) : 1;
    const before = counted.get(seriesId);
    counted.set(seriesId, {
      item: before && before.added >= added ? before.item : item,
      count: (before?.count ?? 0) + size,
      added: Math.max(before?.added ?? added, added),
    });
  }
  for (const [seriesId, { item, count, added }] of counted) {
    offer(seriesId, item, count, added);
  }

  const entries: HomeEntry[] = [...bySeries.values()];
  for (const series of manhwa?.series ?? []) {
    const count = series.newChapters.length;
    if (count === 0) continue;
    entries.push({
      source: "manhwa",
      key: `manhwa:new:${series.id}`,
      titleKey: manhwaTitleKey(series),
      series,
      activityAt: parseTime(series.lastReadAt),
      newCount: count,
      started: Boolean(series.resume && series.lastReadAt),
    });
  }
  // Titles you were into most recently first; a followed title never
  // watched goes after them, newest arrival first.
  const ordered = byActivity(
    [...entries].sort((a, b) => (b.newAt ?? 0) - (a.newAt ?? 0)),
  );
  return ordered.slice(0, limit);
};

/**
 * Recently added across libraries: Jellyfin's latest, newest first, without
 * the titles New for you already shows. The bridge's library has no "added"
 * time yet, so manhwa series join this row only with a server feed.
 */
export const mergeRecentlyAdded = (
  latest: readonly BaseItemDto[],
  exclude: ReadonlySet<string>,
  limit = HOME_RECENT_LIMIT,
): HomeEntry[] => {
  const entries: JellyfinEntry[] = [];
  for (const item of latest) {
    if (!item.Id || !RECENT_TYPES.has(item.Type ?? "")) continue;
    const titleKey = jellyfinTitleKey(item);
    if (exclude.has(titleKey)) continue;
    entries.push({
      source: "jellyfin",
      key: `jellyfin:recent:${item.Id}`,
      titleKey,
      item,
      newAt: parseTime(item.DateCreated),
    });
  }
  return uniqueByTitle(
    entries
      .map((entry, index) => ({ entry, index }))
      .sort(
        (a, b) =>
          (b.entry.newAt ?? 0) - (a.entry.newAt ?? 0) || a.index - b.index,
      )
      .map(({ entry }) => entry),
  ).slice(0, limit);
};

/** What the cards can draw; Latest also returns albums, books and folders. */
const RECENT_TYPES = new Set(["Movie", "Series", "Episode"]);

/**
 * The featured hero (brief §2, Kasper's B borrowing): the newest thing in a
 * title you are watching or reading, then, to fill its pages, the most
 * recent Continue items. A new title you never started (a favourite) is left
 * to the New for you row: the hero's button resumes or reads.
 */
export const pickHero = (
  newForYou: readonly HomeEntry[],
  continueRow: readonly HomeEntry[],
  limit = HOME_HERO_LIMIT,
): HeroEntry[] => {
  const hero: HeroEntry[] = [];
  const used = new Set<string>();
  for (const entry of newForYou) {
    if (hero.length >= limit) break;
    if (!entry.started || used.has(entry.titleKey)) continue;
    used.add(entry.titleKey);
    hero.push({ entry, reason: "new" });
  }
  for (const entry of continueRow) {
    if (hero.length >= limit) break;
    if (used.has(entry.titleKey)) continue;
    used.add(entry.titleKey);
    hero.push({ entry, reason: "continue" });
  }
  return hero;
};

/** The whole feed from the device's sources. */
export const buildClientFeed = (
  video: VideoSources,
  manhwa: ManhwaSources | undefined,
  now: number,
): HomeFeed => {
  const continueRow = mergeContinue(video, manhwa);
  const newForYou = mergeNewForYou(video, manhwa, now);
  const recentlyAdded = mergeRecentlyAdded(
    video.latest,
    new Set(newForYou.map((entry) => entry.titleKey)),
  );
  return {
    hero: pickHero(newForYou, continueRow),
    continue: continueRow,
    newForYou,
    recentlyAdded,
  };
};
