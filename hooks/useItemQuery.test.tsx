import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { useItemQuery } from "./useItemQuery";

const mockGetItems = jest.fn();
jest.mock("@jellyfin/sdk/lib/utils/api", () => ({
  getLibraryApi: () => ({ getItems: mockGetItems }),
}));
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({ getDownloadedItemById: () => undefined }),
}));
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom({}), userAtom: atom({ Id: "user" }) };
});

const listed = {
  Id: "movie-1",
  Type: "Movie",
  Name: "From the list",
  ImageTags: { Primary: "tag" },
};

const open = async (offline: boolean, startFromLists: boolean) => {
  // No garbage collection timer: it keeps Jest from exiting.
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(["home", "recent"], [listed]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return await renderHook(
    () =>
      useItemQuery("movie-1", offline, undefined, undefined, {
        startFromLists,
      }),
    { wrapper },
  );
};

describe("useItemQuery", () => {
  test("starts from the list's copy, then shows the full item", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockGetItems.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = await open(false, true);
    expect(result.current.data?.Name).toBe("From the list");

    answer({ data: { Items: [{ ...listed, Name: "The full item" }] } });
    await waitFor(() =>
      expect(result.current.data?.Name).toBe("The full item"),
    );
  });

  // The page takes this copy's media sources as loaded once it has one.
  test("waits for the answer when not asked to start from a list", async () => {
    mockGetItems.mockReturnValueOnce(new Promise(() => undefined));
    const { result } = await open(false, false);

    expect(result.current.data).toBeUndefined();
  });

  test("offline, never shows a title that is not downloaded", async () => {
    const { result } = await open(true, true);

    await waitFor(() => expect(result.current.data).toBeNull());
  });
});
