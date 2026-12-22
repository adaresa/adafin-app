import { renderHook, waitFor } from "@testing-library/react-native";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";
import { useFavorite } from "./useFavorite";

const mockGetItems = jest.fn();
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getLibraryApi: () => ({ getItems: mockGetItems }),
  getUserDataApi: () => ({}),
}));

// A downloaded song is kept without it: "Add to favorites" on a favorite.
test("asks the server only when the item does not say", async () => {
  mockGetItems.mockResolvedValue({
    data: { Items: [{ Id: "song-1", UserData: { IsFavorite: true } }] },
  });
  const known = await renderHook(
    () =>
      useFavorite({ Id: "song-2", UserData: { IsFavorite: false } as never }),
    { wrapper: JotaiQueryWrapper },
  );
  expect(known.result.current.isFavorite).toBe(false);
  expect(mockGetItems).not.toHaveBeenCalled();

  const { result } = await renderHook(() => useFavorite({ Id: "song-1" }), {
    wrapper: JotaiQueryWrapper,
  });
  await waitFor(() => expect(result.current.isFavorite).toBe(true));
  expect(mockGetItems).toHaveBeenCalledTimes(1);
});
