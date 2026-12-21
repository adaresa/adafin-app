import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { updateNativePlayerEpisodeList } from "@/modules/mpv-player";
import { pushEpisodeList } from "./auxData";
import type { NativePlayerCore, NativeSession } from "./session";

jest.mock("@/modules/mpv-player", () => ({
  updateNativePlayerEpisodeList: jest.fn(async () => undefined),
}));

const episode = (IndexNumber: number, UserData?: object) =>
  ({
    Id: `ep${IndexNumber}`,
    Type: "Episode",
    SeriesId: "series-1",
    IndexNumber,
    UserData,
  }) as BaseItemDto;

test("the episode list shows a finished episode as watched to the end", async () => {
  const downloads = [
    episode(1, { Played: true, PlayedPercentage: 0 }),
    episode(2, { Played: false, PlayedPercentage: 40 }),
    episode(3, { Played: true, PlayedPercentage: 25 }),
    episode(4),
  ];
  const session = { item: downloads[1], offline: true } as NativeSession;

  await pushEpisodeList(
    {
      sessionRef: { current: session },
      apiRef: { current: null },
    } as NativePlayerCore,
    session,
    {
      getDownloadedItems: () => downloads.map((item) => ({ item })),
    } as unknown as Parameters<typeof pushEpisodeList>[2],
  );

  const [rows] = jest.mocked(updateNativePlayerEpisodeList).mock.calls[0];
  expect(rows.map((row) => row.progressPercent)).toEqual([100, 40, 25, 0]);
});
