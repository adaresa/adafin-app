import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { act, renderHook } from "@testing-library/react-native";
import { prefetchServerImage } from "@/components/common/ServerImage";
import { msToTicks } from "@/utils/time";
import { useTrickplay } from "./useTrickplay";

jest.mock("@/components/common/ServerImage", () => ({
  prefetchServerImage: jest.fn(),
}));
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock("@/providers/JellyfinProvider", () => ({
  apiAtom: jest
    .requireActual("jotai")
    .atom({ basePath: "https://jellyfin.example.com", accessToken: "t" }),
}));

const prefetch = jest.mocked(prefetchServerImage);
const HOUR = 3_600_000;
// A picture every 10 seconds, 100 to a sheet: a sheet lasts 1,000 seconds.
const film: BaseItemDto = {
  Id: "film",
  RunTimeTicks: msToTicks(3 * HOUR),
  Trickplay: {
    film: {
      "320": {
        Width: 320,
        Height: 180,
        TileWidth: 10,
        TileHeight: 10,
        Interval: 10_000,
        ThumbnailCount: 1080,
      },
    },
  },
};
const sheets = () =>
  prefetch.mock.calls.map(([url]) => Number(/(\d+)\.jpg/.exec(url)?.[1]));

beforeEach(() => prefetch.mockReset().mockResolvedValue(true));

// Every sheet of a film was fetched and decoded as its video started.
test("fetches the sheets around a position, and nothing by itself", async () => {
  const { result } = await renderHook(() => useTrickplay(film));
  expect(prefetch).not.toHaveBeenCalled();

  await act(async () => result.current.prefetchTrickplayAt(msToTicks(HOUR)));
  expect(sheets()).toEqual([3, 4, 2]);
});

test("stays within the film", async () => {
  const { result } = await renderHook(() => useTrickplay(film));
  await act(async () => result.current.prefetchTrickplayAt(0));
  expect(sheets()).toEqual([0, 1]);

  prefetch.mockClear();
  await act(async () =>
    result.current.prefetchTrickplayAt(msToTicks(3 * HOUR - 1)),
  );
  expect(sheets()).toEqual([10, 9]);
});

test("a seek shows its frame and fetches what lies next to it once", async () => {
  const { result } = await renderHook(() => useTrickplay(film));
  await act(async () => result.current.calculateTrickplayUrl(msToTicks(HOUR)));
  expect(result.current.trickPlayUrl?.url).toContain("/3.jpg");
  expect(sheets()).toEqual([3, 4, 2]);

  await act(async () => result.current.prefetchTrickplayAt(msToTicks(HOUR)));
  expect(prefetch).toHaveBeenCalledTimes(3);
});

test("a sheet that did not come is asked for again", async () => {
  prefetch.mockResolvedValue(false);
  const { result } = await renderHook(() => useTrickplay(film));
  await act(async () => result.current.prefetchTrickplayAt(0));
  await act(async () => result.current.prefetchTrickplayAt(0));
  expect(sheets()).toEqual([0, 1, 0, 1]);
});
