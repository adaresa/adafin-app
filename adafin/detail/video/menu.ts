/**
 * What the video More menu holds (design brief §4.4 slot 4: "mark unread,
 * remove downloads, media info, play in remote session, Cast..."), from the
 * controls upstream's pages carried in their headers and rows. Pure, so the
 * rules for when each one shows are pinned by tests; the page wires each
 * entry to upstream's own code.
 */
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

export type VideoMenuEntry =
  /** Opens the trailer link (upstream's header trailer button). */
  | "trailer"
  /** An episode's series page (upstream's "Series" card row). */
  | "series"
  /** The season on screen, all watched or none (upstream's season row). */
  | "seasonPlayed"
  | "seasonUnplayed"
  /** Plays the show's episodes in random order (upstream's header button). */
  | "shuffle"
  /**
   * Asks Seerr for the seasons the library lacks (upstream's "Request more"
   * on a library series, #2406), in the request sheet.
   */
  | "requestMore"
  /** Streamystats watchlists (upstream's header button). */
  | "watchlist"
  /** Sends Play to another session (upstream's header button, admins). */
  | "remoteSession";

export interface VideoMenuContext {
  item: Pick<BaseItemDto, "Type" | "RemoteTrailers" | "SeriesId">;
  offline: boolean;
  isAdmin: boolean;
  /** `settings.hideRemoteSessionButton`. */
  hideRemoteSession: boolean;
  /** Streamystats is set up and its watchlists are not hidden. */
  watchlists: boolean;
  /** The item can be sent to another session (`canPlayInRemoteSession`). */
  remotePlayable: boolean;
  /** Series page: the episodes of the season on screen, if any. */
  seasonEpisodes?: readonly { UserData?: { Played?: boolean | null } | null }[];
  /** Series page: how many episodes a shuffle would queue. */
  shuffleCount?: number;
  /** Series page: Seerr can be asked for this show (`useSeriesRequest`). */
  seerrRequest?: boolean;
}

/** The first trailer link, as upstream's trailer button opens it. */
export const trailerUrl = (
  item: Pick<BaseItemDto, "RemoteTrailers">,
): string | undefined =>
  item.RemoteTrailers?.find((t) => t.Url)?.Url ?? undefined;

export const videoMenuEntries = (
  context: VideoMenuContext,
): VideoMenuEntry[] => {
  const { item, offline } = context;
  const entries: VideoMenuEntry[] = [];
  if (!offline && trailerUrl(item)) entries.push("trailer");
  if (item.Type === "Episode" && item.SeriesId) entries.push("series");
  const season = context.seasonEpisodes ?? [];
  if (season.length > 0 && !offline) {
    const allPlayed = season.every((episode) => episode.UserData?.Played);
    entries.push(allPlayed ? "seasonUnplayed" : "seasonPlayed");
  }
  // One episode is no shuffle.
  if ((context.shuffleCount ?? 0) > 1) entries.push("shuffle");
  if (!offline && item.Type === "Series" && context.seerrRequest) {
    entries.push("requestMore");
  }
  if (!offline && context.watchlists) entries.push("watchlist");
  if (
    !offline &&
    context.isAdmin &&
    context.remotePlayable &&
    !context.hideRemoteSession &&
    item.Type !== "Program"
  ) {
    entries.push("remoteSession");
  }
  return entries;
};
