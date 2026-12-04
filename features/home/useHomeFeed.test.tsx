/**
 * The hero's Follow button reads `favoriteSeriesIds`, which the server's
 * feeds do not carry: Home asks Jellyfin for it whatever the rows' source.
 */
import "@/augmentations/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { apiAtom } from "@/utils/atoms/api";
import { recordCapabilitiesAtom } from "@/utils/capabilities/atoms";
import { useHomeFeed } from "./useHomeFeed";

jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
jest.mock("@/hooks/useRemapHiddenLibraries", () => ({
  useRemapHiddenLibraries: () => {},
}));

const store = getDefaultStore();
const api = store.get(apiAtom) as ReturnType<typeof makeApi>;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={
      new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: Infinity } },
      })
    }
  >
    {children}
  </QueryClientProvider>
);

test("with the server's feeds, the favourite shows still come from Jellyfin", async () => {
  store.set(recordCapabilitiesAtom, {
    serverUrl: api.basePath,
    outcome: {
      kind: "document",
      capabilities: {
        manhwaNeedsUpdate: false,
        home: {
          api: 1,
          continueUrl: `${api.basePath}/adafin/v1/home/continue`,
          newUrl: `${api.basePath}/adafin/v1/home/new`,
        },
      },
    },
  });
  api.mock.reset();
  api.mock.onGet(/\/adafin\/v1\/home\//).reply(200, {
    entries: [
      {
        kind: "jellyfin",
        item: { Id: "e1", Type: "Episode", SeriesId: "show-1" },
      },
    ],
  });
  api.mock.onGet(/\/UserViews/).reply(200, { Items: [] });
  api.mock.onGet(/\/Items\?/).reply((config) => [
    200,
    {
      Items: /isFavorite=true/i.test(config.url ?? "")
        ? [{ Id: "show-1" }]
        : [],
    },
  ]);

  const { result } = await renderHook(() => useHomeFeed(), { wrapper });

  await waitFor(() => expect(result.current.source).toBe("server"));
  await waitFor(() =>
    expect(result.current.favoriteSeriesIds.has("show-1")).toBe(true),
  );
  expect(result.current.feed.continue.map((entry) => entry.key)).toEqual([
    "jellyfin:continue:e1",
  ]);
});
