import { renderHook } from "@testing-library/react-native";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { HomeEntry, JellyfinEntry } from "./feed";
import { useContinueMenu } from "./useContinueMenu";

type Sheet = {
  options: string[];
  destructiveButtonIndex: number;
  cancelButtonIndex: number;
};
const mockShow = jest.fn<void, [Sheet, (index?: number) => void]>();
const mockMark = jest.fn();
const mockHide = jest.fn();

jest.mock("@/hooks/useActionSheet", () => ({
  useActionSheet: () => ({ showActionSheetWithOptions: mockShow }),
}));
jest.mock("@/hooks/useMarkAsPlayed", () => ({
  useMarkItemsPlayed: () => mockMark,
}));
jest.mock("./useContinueHides", () => ({
  useContinueHides: () => ({ hide: mockHide }),
}));

const episode: JellyfinEntry = {
  source: "jellyfin",
  key: "jellyfin:e4",
  titleKey: "jellyfin:show",
  item: {
    Id: "e4",
    Type: "Episode",
    SeriesId: "show",
    ParentIndexNumber: 2,
    IndexNumber: 4,
  },
};
const movie: JellyfinEntry = {
  source: "jellyfin",
  key: "jellyfin:m",
  titleKey: "jellyfin:m",
  item: { Id: "m", Type: "Movie" },
};
const manhwa: HomeEntry = {
  source: "manhwa",
  key: "manhwa:b",
  titleKey: "manhwa:s",
  series: { id: "s", title: "S" } as LibrarySeries,
};

/** Opens the menu on a card; answers its sheet and what a choice does. */
const openOn = async (
  entry: HomeEntry,
  playElsewhere?: Parameters<typeof useContinueMenu>[0]["playElsewhere"],
) => {
  const open = jest.fn();
  const { result } = await renderHook(() =>
    useContinueMenu({ open, row: "continue", playElsewhere }),
  );
  result.current(entry, "Title");
  const [sheet, choose] = mockShow.mock.calls[0];
  return { sheet, choose, open };
};

beforeEach(() => jest.clearAllMocks());

describe("The Continue card's menu", () => {
  test("marks the card's episode as watched, not the show", async () => {
    const { sheet, choose } = await openOn(episode);

    expect(sheet.options[1]).toBe("adafin.home.menu_mark_episode_watched");
    choose(1);
    expect(mockMark).toHaveBeenCalledWith([episode.item], true);
    expect(mockHide).not.toHaveBeenCalled();
  });

  test("marks a film as watched", async () => {
    const { sheet, choose } = await openOn(movie);

    expect(sheet.options[1]).toBe("item_card.mark_played");
    choose(1);
    expect(mockMark).toHaveBeenCalledWith([movie.item], true);
  });

  test("removes with the destructive option, and does nothing on Cancel", async () => {
    const { sheet, choose } = await openOn(episode);

    choose(sheet.cancelButtonIndex);
    choose(undefined);
    expect(mockHide).not.toHaveBeenCalled();
    choose(sheet.destructiveButtonIndex);
    expect(mockHide).toHaveBeenCalledWith(episode);
    expect(mockMark).not.toHaveBeenCalled();
  });

  test("plays the card's episode on the TV, first in the menu", async () => {
    const run = jest.fn();
    const playElsewhere = jest.fn(() => ({ label: "Play on SHIELD", run }));
    const { sheet, choose } = await openOn(episode, playElsewhere);

    expect(playElsewhere).toHaveBeenCalledWith(episode.item);
    expect(sheet.options[0]).toBe("Play on SHIELD");
    choose(0);
    expect(run).toHaveBeenCalledTimes(1);
    choose(sheet.destructiveButtonIndex);
    expect(mockHide).toHaveBeenCalledWith(episode);
  });

  test("offers a manhwa series no watched mark", async () => {
    const { sheet, choose, open } = await openOn(manhwa);

    expect(sheet.options).toEqual([
      "adafin.home.menu_go_to_series",
      "adafin.home.remove_from_continue",
      "common.cancel",
    ]);
    choose(0);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
