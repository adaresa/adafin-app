// Home's rows as pure data. The device merge below and the server's feeds
// (serverFeed.ts, Continue and New for you only) fill the same HomeFeed.
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import {
  HOME_CONTINUE_IN_SIGHT,
  HOME_CONTINUE_LIMIT,
  HOME_HERO_LIMIT,
  HOME_NEW_LIMIT,
  HOME_NEW_MAX_AGE_DAYS,
  HOME_RECENT_LIMIT,
} from "@/constants/Home";
import type { LibrarySeries } from "@/features/manhwa/api/library";

const DAY_MS = 24 * 60 * 60 * 1000;

export type HomeEntry = JellyfinEntry | ManhwaEntry;

interface EntryBase {
  key: string;
  /** One per row: a show, a film, a manhwa series. */
  titleKey: string;
  /** Last watched or read, ms since the epoch. */
  activityAt?: number;
  newCount?: number;
  newAt?: number;
  /** Watched or read some of it; the hero offers only these, its button resumes. */
  started?: boolean;
}

export interface JellyfinEntry extends EntryBase {
  source: "jellyfin";
  item: BaseItemDto;
  nextUp?: boolean;
  /** What Resume or Play starts; absent, the hero opens the title's page. */
  play?: BaseItemDto;
}

export interface ManhwaEntry extends EntryBase {
  source: "manhwa";
  series: LibrarySeries;
}

export interface HeroEntry {
  entry: HomeEntry;
  reason: "new" | "continue";
  /** The same title's Continue entry, for the menu a Continue card has. */
  continuing?: HomeEntry;
}

/** What there is to show, before a screen decides which row shows what. */
export interface HomeEntries {
  continue: HomeEntry[];
  newForYou: HomeEntry[];
  /** The newest in the library, as the server sent it. */
  latest: BaseItemDto[];
}

export interface HomeFeed {
  hero: HeroEntry[];
  continue: HomeEntry[];
  newForYou: HomeEntry[];
  recentlyAdded: HomeEntry[];
}

export interface VideoSources {
  resume: BaseItemDto[];
  nextUp: BaseItemDto[];
  /** Played episodes, newest first: each show's last activity. */
  recentlyPlayed: BaseItemDto[];
  /** Grouped by /Items/Latest: a Series entry carries `ChildCount` new ones. */
  latestEpisodes: BaseItemDto[];
  latest: BaseItemDto[];
  /** Favourites count as followed, so their new episodes count. */
  favoriteSeriesIds: ReadonlySet<string>;
}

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

const seriesIdOf = (item: BaseItemDto): string | undefined =>
  item.Type === "Series"
    ? (item.Id ?? undefined)
    : (item.SeriesId ?? undefined);

export const jellyfinTitleKey = (item: BaseItemDto): string =>
  `jellyfin:${seriesIdOf(item) ?? item.Id ?? ""}`;

export const manhwaTitleKey = (series: LibrarySeries): string =>
  `manhwa:${series.id}`;

// Newest play of any episode: Jellyfin's series records carry no such date.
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

const isCaughtUp = (series: LibrarySeries) =>
  series.chapters > 0 &&
  series.read >= series.chapters &&
  series.newChapters.length === 0;

// Undated entries keep their source's order (next up is already by recency).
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
  // Sorted before dedup, so resume beats next up of the same show on a tie.
  return uniqueByTitle(byActivity(entries)).slice(0, limit);
};

// Jellyfin has no "following" record: a show is followed when watched or a
// favourite, and an episode is new when it arrived after you last watched.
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

  for (const item of video.nextUp) {
    const seriesId = item.SeriesId;
    const added = parseTime(item.DateCreated);
    if (!seriesId || added === undefined || !isNew(seriesId, added)) continue;
    offer(seriesId, item, 1, added);
  }
  // The card stays the next up when there is one, else the newest arrival.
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
  // A followed title never watched goes last, newest arrival first.
  const ordered = byActivity(
    [...entries].sort((a, b) => (b.newAt ?? 0) - (a.newAt ?? 0)),
  );
  return ordered.slice(0, limit);
};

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

// Latest also returns albums, books and folders, which the cards can't draw.
const RECENT_TYPES = new Set(["Movie", "Series", "Episode"]);

// What is new in a title you started; the button resumes or reads, so an
// unstarted one stays out. With nothing new, the last thing you had open. Never
// a tour of Continue, which sits right under it.
export const pickHero = (
  newForYou: readonly HomeEntry[],
  continueRow: readonly HomeEntry[],
  limit = HOME_HERO_LIMIT,
): HeroEntry[] => {
  const continuing = new Map(
    continueRow.map((entry) => [entry.titleKey, entry]),
  );
  const fresh = uniqueByTitle(newForYou.filter((entry) => entry.started))
    .slice(0, limit)
    .map(
      (entry): HeroEntry => ({
        entry,
        reason: "new",
        continuing: continuing.get(entry.titleKey),
      }),
    );
  const [latest] = continueRow;
  if (fresh.length > 0 || !latest) return fresh;
  return [{ entry: latest, reason: "continue", continuing: latest }];
};

/** A page that is alone stands still, so its title is always in sight. */
const heroAlone = (hero: readonly HeroEntry[]) =>
  hero.length === 1 ? hero[0].entry.titleKey : undefined;

/**
 * Continue as its row shows it. Only the title that stands in the hero above
 * leaves: a hero of several pages turns by itself, and what you are watching
 * must not turn away with it.
 */
export const continueUnder = (
  hero: readonly HeroEntry[],
  continueRow: readonly HomeEntry[],
  newForYou: readonly HomeEntry[],
): HomeEntry[] => {
  const alone = heroAlone(hero);
  const counts = new Map(
    newForYou.map((entry) => [entry.titleKey, entry.newCount]),
  );
  return continueRow
    .filter((entry) => entry.titleKey !== alone)
    .map((entry) => {
      const newCount = counts.get(entry.titleKey);
      return newCount ? { ...entry, newCount } : entry;
    });
};

/**
 * The titles in sight above a row of new things: the hero's pages and
 * Continue's first cards, which say what is new themselves. A title further
 * along Continue doesn't count, or something new would only be there to scroll to.
 */
export const titlesInSight = (
  hero: readonly HeroEntry[],
  continueShown: readonly HomeEntry[],
): Set<string> =>
  new Set([
    ...hero.map(({ entry }) => entry.titleKey),
    ...continueShown
      .slice(0, HOME_CONTINUE_IN_SIGHT)
      .map((entry) => entry.titleKey),
  ]);

/** Home's rows, laid out so that going down the page doesn't show a title over and over. */
export const layOutFeed = ({
  continue: continueRow,
  newForYou,
  latest,
}: HomeEntries): HomeFeed => {
  const hero = pickHero(newForYou, continueRow);
  const continueShown = continueUnder(hero, continueRow, newForYou);
  const inSight = titlesInSight(hero, continueShown);
  return {
    hero,
    continue: continueShown,
    newForYou: newForYou.filter((entry) => !inSight.has(entry.titleKey)),
    // To discover: not what you already started, or see as new above.
    recentlyAdded: mergeRecentlyAdded(
      latest,
      new Set([...continueRow, ...newForYou].map((entry) => entry.titleKey)),
    ),
  };
};
