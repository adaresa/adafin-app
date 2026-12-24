import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";

/** Folders and by-name kinds: no stream, but the server can expand them. */
const CONTAINER_KINDS: readonly BaseItemKind[] = [
  "AggregateFolder",
  "BasePluginFolder",
  "BoxSet",
  "Channel",
  "ChannelFolderItem",
  "CollectionFolder",
  "Folder",
  "Genre",
  "ManualPlaylistsFolder",
  "MusicAlbum",
  "MusicArtist",
  "MusicGenre",
  "Person",
  "PhotoAlbum",
  "Playlist",
  "PlaylistsFolder",
  "Season",
  "Series",
  "Studio",
  "UserRootFolder",
  "UserView",
  "Year",
];

const UNPLAYABLE_LEAF_KINDS: readonly BaseItemKind[] = ["Book", "Photo"];

/**
 * PlaybackInfo answers these with a 400 or 500. A deny list on purpose: an
 * unknown new kind keeps its Play button and the server decides.
 */
const UNPLAYABLE_KINDS: ReadonlySet<BaseItemKind> = new Set<BaseItemKind>([
  ...CONTAINER_KINDS,
  ...UNPLAYABLE_LEAF_KINDS,
]);

/** Negotiated through the channel, not a file: its location type must never stop one. */
const LIVE_TV_KINDS: ReadonlySet<BaseItemKind> = new Set<BaseItemKind>([
  "Program",
  "TvChannel",
  "LiveTvChannel",
  "LiveTvProgram",
]);

/**
 * Behind every Play affordance and the stream negotiation itself. `MediaType`
 * too, since the server marks books and photos there whatever the kind.
 */
export const isPlayableItem = (
  item: Pick<BaseItemDto, "Type" | "MediaType" | "LocationType">,
): boolean => {
  if (item.MediaType === "Book" || item.MediaType === "Photo") return false;
  if (hasNoSource(item)) return false;
  return !item.Type || !UNPLAYABLE_KINDS.has(item.Type);
};

/**
 * Listed by the server with no file behind it: a missing or unaired episode, or a plugin's title
 * with no source yet. The player would wait on a black screen for ever.
 */
export const hasNoSource = (
  item: Pick<BaseItemDto, "Type" | "LocationType">,
): boolean =>
  item.LocationType === "Virtual" &&
  !(item.Type && LIVE_TV_KINDS.has(item.Type));

/** The string that says why there is no Play button. */
export const unplayableReasonKey = (
  item: Pick<BaseItemDto, "Type" | "LocationType">,
): "player.no_playable_source" | "player.unsupported_item_type" =>
  hasNoSource(item)
    ? "player.no_playable_source"
    : "player.unsupported_item_type";
