// Smart downloads: a finished downloaded unit is removed and the next ones of
// the title are fetched.

export interface SmartUnit {
  id: string;
  /** The server's word, or this device's. */
  finished: boolean;
  downloaded: boolean;
  /** Queued, downloading, waiting or paused in an engine. */
  pending: boolean;
}

export interface SmartPlan {
  remove: string[];
  download: string[];
}

const NOTHING: SmartPlan = { remove: [], download: [] };

/**
 * Acts only once a downloaded unit is finished; then keeps the `keep`
 * unfinished units after the furthest finished one (a skipped earlier unit is
 * not fetched again). `units` are in order.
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
