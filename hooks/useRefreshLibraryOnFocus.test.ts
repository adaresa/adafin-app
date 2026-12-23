import { QueryClient } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import { useRefreshLibraryOnFocus } from "./useRefreshLibraryOnFocus";

const mockClient = new QueryClient();
let mockFocus = () => {};
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
  },
}));
jest.mock("@/hooks/useNetworkAwareQueryClient", () => ({
  useNetworkAwareQueryClient: () => mockClient,
}));

test("coming back refreshes Home, but not its random suggestions", async () => {
  const stale = (key: string) =>
    mockClient.getQueryState(["home", key])?.isInvalidated;
  for (const key of ["resumeItems", "suggestedMovies"])
    mockClient.setQueryData(["home", key], []);
  await renderHook(() => useRefreshLibraryOnFocus());

  mockFocus();
  expect(stale("resumeItems")).toBe(false);
  mockFocus();
  expect(stale("resumeItems")).toBe(true);
  expect(stale("suggestedMovies")).toBe(false);
});
