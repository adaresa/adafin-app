import i18next from "i18next";
import { episodeCode, episodeNumberLabel } from "@/utils/episodeLabel";

beforeAll(() =>
  i18next.init({
    lng: "fr",
    resources: {
      fr: {
        translation: {
          item_card: { episode_number: "Épisode {{episode_number}}" },
        },
      },
    },
  }),
);

// The players and the episode header wrote "Episode" in English whatever the
// app's language, next to the launcher tile's "Épisode 3".
test("numbers an episode in the app's language", () => {
  expect(episodeNumberLabel(i18next.t, 3)).toBe("Épisode 3");
});

// An episode with no number: the sentence's template, or "undefined", showed.
test("an episode without a number gets no number label", () => {
  expect(episodeNumberLabel(i18next.t, undefined)).toBe("");
  expect(episodeNumberLabel(i18next.t, null)).toBe("");
});

// Jellyfin gives no season number to the episodes of a "Season Unknown": the
// cards read "Sundefined:E1100".
describe("episodeCode", () => {
  test.each([
    ["both numbers", 1, 2, "S1:E2"],
    ["a special", 0, 2, "S0:E2"],
    ["an episode 0", 1, 0, "S1:E0"],
    ["no season", undefined, 1100, "E1100"],
    ["a null season", null, 1100, "E1100"],
    ["no episode", 1, undefined, ""],
    ["a null episode", 1, null, ""],
    ["neither", undefined, undefined, ""],
    ["both null", null, null, ""],
  ])("with %s", (_name, ParentIndexNumber, IndexNumber, expected) => {
    expect(episodeCode({ ParentIndexNumber, IndexNumber }, ":")).toBe(expected);
  });

  test("puts the caller's separator between the two numbers", () => {
    const episode = { ParentIndexNumber: 1, IndexNumber: 2 };

    expect(episodeCode(episode)).toBe("S1E2");
    expect(episodeCode(episode, " ")).toBe("S1 E2");
  });
});
