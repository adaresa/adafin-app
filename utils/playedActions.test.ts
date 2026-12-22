import type { UserItemDataDto } from "@jellyfin/sdk/lib/generated-client/models";
import { playedActions } from "./playedActions";

const BOTH = { markPlayed: true, markUnplayed: true };
const PLAYED_ONLY = { markPlayed: true, markUnplayed: false };
const UNPLAYED_ONLY = { markPlayed: false, markUnplayed: true };

test.each<
  [
    string,
    Partial<UserItemDataDto> | undefined,
    number | undefined,
    typeof BOTH,
  ]
>([
  ["a watched film", { Played: true }, undefined, UNPLAYED_ONLY],
  ["an unwatched film", { Played: false }, undefined, PLAYED_ONLY],
  // Unwatched clears the resume point.
  ["a film half way", { PlaybackPositionTicks: 5 }, undefined, BOTH],
  ["a show not begun", { UnplayedItemCount: 72 }, 72, PLAYED_ONLY],
  ["a show partly watched", { UnplayedItemCount: 29 }, 72, BOTH],
  ["a show whose total is unknown", { UnplayedItemCount: 29 }, undefined, BOTH],
  [
    "a finished show",
    { Played: true, UnplayedItemCount: 0 },
    72,
    UNPLAYED_ONLY,
  ],
  ["an item without user data", undefined, undefined, BOTH],
])("%s", (_name, UserData, RecursiveItemCount, expected) => {
  expect(
    playedActions({
      UserData: UserData as UserItemDataDto | undefined,
      RecursiveItemCount,
    }),
  ).toEqual(expected);
});
