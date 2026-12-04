import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";

// Jellyfin 12 gives these views new ids once, at the upgrade (jellyfin/jellyfin#17714). An admin
// can create a boxsets library, so only a type listed once can match a vanished id to its new one.
const SINGLETON_VIEW_TYPES = new Set(["livetv", "boxsets", "playlists"]);

export type HiddenViewOrigins = Record<string, string>;

// Before Jellyfin 12 these ids derive from names, so two servers can share one, and each
// user's Playlists view has its own.
export const originKey = (serverId: string, userId: string, id: string) =>
  `${serverId}\u0000${userId}\u0000${id}`;

export interface HiddenLibraries {
  hidden: string[];
  origins: HiddenViewOrigins;
}

// A vanished singleton view hides the current view of its type too. The old id stays: the
// hidden list is shared by every server. A regular library is left alone, as it can come back.
export function remapHiddenLibraries(
  hidden: readonly string[],
  knownOrigins: Readonly<HiddenViewOrigins>,
  views: readonly Pick<BaseItemDto, "Id" | "CollectionType" | "ServerId">[],
  userId: string,
): HiddenLibraries {
  // Every view in one answer comes from the server that gave it.
  const serverId = views.find((view) => view.ServerId)?.ServerId;
  if (!serverId) return { hidden: [...hidden], origins: { ...knownOrigins } };
  const keyOf = (id: string) => originKey(serverId, userId, id);

  const listed = new Set<string>();
  // null once a second view of the type turns up.
  const idByType = new Map<string, string | null>();
  for (const { Id, CollectionType } of views) {
    if (!Id) continue;
    listed.add(Id);
    if (CollectionType && SINGLETON_VIEW_TYPES.has(CollectionType)) {
      idByType.set(CollectionType, idByType.has(CollectionType) ? null : Id);
    }
  }

  const origins: HiddenViewOrigins = { ...knownOrigins };
  for (const [type, id] of idByType) {
    if (!id) continue;
    if (hidden.includes(id)) origins[keyOf(id)] = type;
    else delete origins[keyOf(id)];
  }

  const result = new Set(hidden);
  for (const id of hidden) {
    if (listed.has(id)) continue;
    const type = knownOrigins[keyOf(id)];
    const current = type ? idByType.get(type) : undefined;
    if (!current) continue;
    result.add(current);
    origins[keyOf(current)] = type;
    // Carried over once, for every profile on this server: the hidden list is the device's.
    for (const known of Object.keys(origins)) {
      if (
        known.startsWith(`${serverId}\u0000`) &&
        known.endsWith(`\u0000${id}`)
      ) {
        delete origins[known];
      }
    }
  }

  return { hidden: [...result], origins };
}
