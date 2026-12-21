import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { JobStatus } from "@/providers/Downloads/types";
import { clearMmkv } from "@/test-utils/mmkv";
import { failedVideos, retryFailedVideo } from "./failedVideos";

const job = (id: string): JobStatus =>
  ({
    id,
    itemId: id,
    item: { Id: id, Type: "Movie", Name: id } as BaseItemDto,
    inputUrl: `https://jf.example.com/Items/${id}/Download`,
    deviceId: "device",
    progress: 30,
    status: "error",
    timestamp: new Date(),
    mediaSource: { Id: "source" },
    maxBitrate: { key: "Max", value: undefined },
    audioStreamIndex: 1,
    subtitleStreamIndex: 2,
  }) as JobStatus;

beforeEach(() => {
  clearMmkv();
  failedVideos.reload();
  jest.useFakeTimers({ now: new Date("2026-12-02T12:00:00Z") });
});

afterEach(() => jest.useRealTimers());

describe("failed video downloads", () => {
  test("keep what a retry needs, across a relaunch", () => {
    failedVideos.add(job("A"));
    failedVideos.reload();
    expect(failedVideos.get("A")).toMatchObject({
      inputUrl: "https://jf.example.com/Items/A/Download",
      audioStreamIndex: 1,
      subtitleStreamIndex: 2,
    });
  });

  test("only recent failures are taken for the network going away", () => {
    failedVideos.add(job("OLD"));
    jest.setSystemTime(new Date("2026-12-02T12:05:00Z"));
    failedVideos.add(job("NEW"));

    failedVideos.markWaiting("wifi", Date.parse("2026-12-02T12:04:30Z"));

    expect(failedVideos.get("NEW")?.waitsFor).toBe("wifi");
    expect(failedVideos.get("OLD")?.waitsFor).toBeUndefined();
    expect(failedVideos.waiting().map((entry) => entry.itemId)).toEqual([
      "NEW",
    ]);
  });

  test("a retry that starts leaves the list", async () => {
    failedVideos.add(job("A"));
    const startAgain = jest.fn().mockResolvedValue("started");

    await retryFailedVideo(failedVideos.get("A")!, startAgain);

    expect(startAgain).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: "A",
        mediaSource: { Id: "source" },
        audioStreamIndex: 1,
        subtitleStreamIndex: 2,
      }),
    );
    expect(failedVideos.get("A")).toBeUndefined();
  });

  test("a retry with no stream or no space shows as failed again", async () => {
    failedVideos.add(job("A"));
    await retryFailedVideo(
      failedVideos.get("A")!,
      jest.fn().mockResolvedValue("no_space"),
    );
    expect(failedVideos.get("A")?.failure).toBe("no_space");
  });

  test("keep why they failed until a retry fails another way", async () => {
    failedVideos.add({ ...job("A"), failure: "conversion" });
    failedVideos.reload();
    expect(failedVideos.get("A")?.failure).toBe("conversion");

    await retryFailedVideo(
      failedVideos.get("A")!,
      jest.fn().mockResolvedValue("no_url"),
    );

    expect(failedVideos.get("A")).toBeDefined();
    expect(failedVideos.get("A")?.failure).toBeUndefined();
  });

  test("a retry that cannot start shows as failed again, not waiting", async () => {
    failedVideos.add(job("A"));
    failedVideos.markWaiting("network", 0);
    const start = jest.fn().mockRejectedValue(new Error("no"));

    await retryFailedVideo(failedVideos.get("A")!, start);

    expect(failedVideos.get("A")).toBeDefined();
    expect(failedVideos.get("A")?.waitsFor).toBeUndefined();
  });
});
