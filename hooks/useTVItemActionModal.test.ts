import { renderHook } from "@testing-library/react-native";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import type { TVOptionPage } from "@/utils/atoms/tvOptionModal";

// The hook hands out a new function on every render, as the real one does;
// each render's are kept to tell them apart.
const mockMarkByRender: jest.Mock[] = [];
const mockShowOptions = jest.fn();
const mockPush = jest.fn();

jest.mock("@/hooks/useMarkAsPlayed", () => ({
  useMarkItemsPlayed: () => {
    const mark = jest.fn();
    mockMarkByRender.push(mark);
    return mark;
  },
}));
jest.mock("@/hooks/useTVOptionModal", () => ({
  useTVOptionModal: () => ({ showOptions: mockShowOptions }),
}));
jest.mock("@/hooks/useAppRouter", () => {
  const router = { push: (...args: unknown[]) => mockPush(...args) };
  return () => router;
});

const panel = () => mockShowOptions.mock.lastCall?.[0] as TVOptionPage<number>;

describe("useTVItemActionModal", () => {
  beforeEach(() => {
    mockShowOptions.mockClear();
    mockPush.mockClear();
    mockMarkByRender.length = 0;
  });

  // The TV rows, cards and hero are memoized and take this callback as a
  // prop: a new one on every render re-rendered all of them.
  it("keeps showItemActions stable across renders", async () => {
    const { result, rerender } = await renderHook(() => useTVItemActionModal());
    const first = result.current.showItemActions;
    await rerender({});
    await rerender({});
    expect(result.current.showItemActions).toBe(first);
  });

  it("marks the item played with the function of the latest render", async () => {
    const { result, rerender } = await renderHook(() => useTVItemActionModal());
    await rerender({});
    const film = { Id: "m1", Name: "Movie" };

    result.current.showItemActions(film);
    panel().onSelect(0);

    expect(mockMarkByRender[0]).not.toHaveBeenCalled();
    expect(mockMarkByRender.at(-1)).toHaveBeenCalledWith([film], true);
  });

  it("offers an episode's show", async () => {
    const { result } = await renderHook(() => useTVItemActionModal());

    result.current.showItemActions({
      Id: "e1",
      Type: "Episode",
      Name: "Pilot",
      SeriesName: "Show",
      SeriesId: "s1",
    });

    expect(panel().title).toBe("Show · Pilot");
    expect(panel().options.map(({ label }) => label)).toEqual([
      "adafin.home.menu_go_to_show",
      "item_card.mark_played",
    ]);
    panel().onSelect(0);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/series/[id]",
      params: { id: "s1" },
    });
  });
});
