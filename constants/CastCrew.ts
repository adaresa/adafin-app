import type { PersonKind } from "@jellyfin/sdk/lib/generated-client/models";

// Limits count distinct people after credits are merged, not credits.

/** The TV text line, when cast cards are not shown. */
export const TV_CAST_TEXT_LIMIT = 3;
export const TV_CAST_CARD_LIMIT = 10;
/** Keeps actor rows from overwhelming the item page. */
export const MORE_MOVIES_ACTORS_LIMIT = 3;

/** Guest stars are an episode's cast; crew is left out so it never takes an actor's row. */
export const CAST_KINDS: readonly PersonKind[] = ["Actor", "GuestStar"];

export const TV_CAST_KINDS: readonly PersonKind[] = ["Actor"];
