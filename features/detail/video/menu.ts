import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

export type VideoMenuEntry =
  /** An episode's series page. */
  | "series"
  /** The season on screen, all watched or none. */
  | "seasonPlayed"
  | "seasonUnplayed"
  /** Asks Seerr for the seasons the library lacks, in the request sheet. */
  | "requestMore"
  /** Starts or joins a SyncPlay group with this title. */
  | "watchTogether"
  | "watchlist"
  /** Sends Play to another device. */
  | "remoteSession"
  /** The file's size, picture and tracks. */
  | "fileDetails";

export interface VideoMenuContext {
  item: Pick<BaseItemDto, "Type" | "SeriesId">;
  offline: boolean;
  /** `settings.hideRemoteSessionButton`. */
  hideRemoteSession: boolean;
  /** Streamystats is set up and its watchlists are not hidden. */
  watchlists: boolean;
  /** The item can be sent to another session (`canPlayInRemoteSession`). */
  remotePlayable: boolean;
  /** Series page: the episodes of the season on screen, if any. */
  seasonEpisodes?: readonly { UserData?: { Played?: boolean | null } | null }[];
  /** Series page: Seerr can be asked for this show (`useSeriesRequest`). */
  seerrRequest?: boolean;
  /** This device can watch in a group, and the page has something to queue. */
  watchTogether?: boolean;
  /** Film or episode page: the server described the file, and technical details are on. */
  fileDetails?: boolean;
}

export const videoMenuEntries = (
  context: VideoMenuContext,
): VideoMenuEntry[] => {
  const { item, offline } = context;
  const entries: VideoMenuEntry[] = [];
  if (item.Type === "Episode" && item.SeriesId) entries.push("series");
  const season = context.seasonEpisodes ?? [];
  if (season.length > 0 && !offline) {
    const allPlayed = season.every((episode) => episode.UserData?.Played);
    entries.push(allPlayed ? "seasonUnplayed" : "seasonPlayed");
  }
  if (!offline && item.Type === "Series" && context.seerrRequest) {
    entries.push("requestMore");
  }
  if (!offline && context.watchTogether) entries.push("watchTogether");
  if (!offline && context.watchlists) entries.push("watchlist");
  if (
    !offline &&
    context.remotePlayable &&
    !context.hideRemoteSession &&
    item.Type !== "Program"
  ) {
    entries.push("remoteSession");
  }
  if (!offline && context.fileDetails) entries.push("fileDetails");
  return entries;
};
