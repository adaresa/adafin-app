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

/**
 * Behind every Play affordance and the stream negotiation itself. `MediaType`
 * too, since the server marks books and photos there whatever the kind.
 */
export const isPlayableItem = (
  item: Pick<BaseItemDto, "Type" | "MediaType">,
): boolean => {
  if (item.MediaType === "Book" || item.MediaType === "Photo") return false;
  return !item.Type || !UNPLAYABLE_KINDS.has(item.Type);
};
