/**
 * Smart downloads (design brief §3, §7.1; Netflix's "Download Next Episode"):
 * once you finish a downloaded episode or chapter, it is removed and the next
 * ones of the same title are downloaded, so what is on the phone stays what
 * you watch or read next. Opt-in, app-only, through each engine's own
 * enqueue, so the Wi-Fi rule and the storage checks hold as for any download.
 *
 * The decision is pure: one title's units in order, what is finished and
 * what is on the device.
 */

export interface SmartUnit {
  id: string;
  /** Watched or read to the end (the server's word, or this device's). */
  finished: boolean;
  /** A copy is on this device. */
  downloaded: boolean;
  /** Queued, downloading, waiting or paused in an engine. */
  pending: boolean;
}

export interface SmartPlan {
  /** Finished units with a copy on the device. */
  remove: string[];
  /** The next units to download, in order. */
  download: string[];
}

const NOTHING: SmartPlan = { remove: [], download: [] };

/**
 * One title's plan. It acts only after a downloaded unit was finished: a
 * title you never downloaded, or one whose downloads are all unwatched, is
 * left as it is. Then the `keep` units after the furthest finished one that
 * are not finished yet are kept downloaded (an earlier unit you skipped is
 * not fetched again), and the finished downloads go.
 *
 * @param units the title's units in order: episodes by season and number,
 *   chapters by number.
 */
export const planSmartDownloads = (
  units: readonly SmartUnit[],
  keep: number,
): SmartPlan => {
  const remove = units
    .filter((unit) => unit.finished && unit.downloaded)
    .map((unit) => unit.id);
  if (remove.length === 0) return NOTHING;

  let furthest = -1;
  units.forEach((unit, index) => {
    if (unit.finished) furthest = index;
  });
  const next = units
    .slice(furthest + 1)
    .filter((unit) => !unit.finished)
    .slice(0, Math.max(0, keep));
  return {
    remove,
    download: next
      .filter((unit) => !unit.downloaded && !unit.pending)
      .map((unit) => unit.id),
  };
};

/** A show's episodes as smart units, in season and episode order. */
export const episodeUnits = (
  episodes: readonly {
    Id?: string | null;
    ParentIndexNumber?: number | null;
    IndexNumber?: number | null;
    UserData?: { Played?: boolean | null } | null;
  }[],
  downloaded: (id: string) => { played: boolean } | undefined,
  pending: (id: string) => boolean,
): SmartUnit[] =>
  episodes
    // Specials sit outside the story's order, as Next Up leaves them out.
    .filter((episode) => episode.Id && episode.ParentIndexNumber !== 0)
    .map((episode, index) => ({ episode, index }))
    .sort(
      (a, b) =>
        (a.episode.ParentIndexNumber ?? 0) -
          (b.episode.ParentIndexNumber ?? 0) ||
        (a.episode.IndexNumber ?? 0) - (b.episode.IndexNumber ?? 0) ||
        a.index - b.index,
    )
    .map(({ episode }) => {
      const id = episode.Id as string;
      const local = downloaded(id);
      return {
        id,
        // Watched on this device and not synced yet counts too.
        finished: Boolean(episode.UserData?.Played || local?.played),
        downloaded: Boolean(local),
        pending: pending(id),
      };
    });

/** A manhwa series' chapters as smart units, in reading order. */
export const chapterUnits = (
  chapters: readonly {
    id: string;
    numberSort: number;
    progress?: { completed: boolean };
  }[],
  local: (
    bookId: string,
  ) => { read: boolean; downloaded: boolean; pending: boolean } | undefined,
): SmartUnit[] =>
  [...chapters]
    .sort((a, b) => a.numberSort - b.numberSort)
    .map((chapter) => {
      const own = local(chapter.id);
      return {
        id: chapter.id,
        finished: Boolean(chapter.progress?.completed || own?.read),
        downloaded: Boolean(own?.downloaded),
        pending: Boolean(own?.pending),
      };
    });
