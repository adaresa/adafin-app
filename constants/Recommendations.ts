import type { BaseItemKind } from "@jellyfin/sdk/lib/generated-client/models";

/** What Jellyfin's web client asks for; the row scrolls past the first screen. */
export const SIMILAR_ITEMS_LIMIT = 12;

/** The server never answers for an episode; other kinds' answers are not worth a row. */
export const SIMILAR_ITEMS_SOURCE_TYPES: readonly BaseItemKind[] = [
  "Movie",
  "Series",
];
