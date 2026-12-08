import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { DOCUMENTS, fakeFiles } from "@/test-utils/fileSystem";
import { clearMmkv } from "@/test-utils/mmkv";

// The pending records and the processes are real: parking moves a record out
// of the engine's store, and the engine's handlers decide by that store.
const mockDownloader = {
  enqueueDownload: jest.fn(),
  cancelDownload: jest.fn(),
  cancelQueuedDownload: jest.fn(),
};
jest.mock("@/modules", () => ({
  get BackgroundDownloader() {
    return mockDownloader;
  },
}));
jest.mock("@/utils/customHeaders", () =>
  jest.requireActual("@/test-utils/customHeaders").customHeadersModule(),
);

import { processesAtom } from "@/providers/DownloadProvider";
import {
  getPendingDownload,
  type PendingDownload,
  savePendingDownload,
} from "@/providers/Downloads/pendingDownloads";
import type { JobStatus } from "@/providers/Downloads/types";
import { store } from "@/utils/store";
import {
  cancelParkedVideo,
  forgetParkedIfRestarted,
  parkedStore,
  parkVideo,
  resumeVideo,
} from "./parked";

const SUBTITLE = `${DOCUMENTS}/show_s01e01_subtitle_2.subrip`;
const TRICKPLAY = `${DOCUMENTS}/show_s01e01_trickplay`;
const SIDECARS = [SUBTITLE, TRICKPLAY, `${TRICKPLAY}/0.jpg`];

const item: BaseItemDto = {
  Id: "item-1",
  Name: "Neverland",
  Type: "Episode",
  SeriesName: "Show",
  ParentIndexNumber: 1,
  IndexNumber: 1,
};

const record = (overrides: Partial<PendingDownload> = {}): PendingDownload => ({
  itemId: "item-1",
  status: "downloading",
  taskId: 7,
  enqueuedAt: "2026-12-02T10:00:00.000Z",
  inputUrl: "https://jellyfin.example/Items/item-1/Download",
  videoFileName: "show_s01e01.mp4",
  item,
  mediaSource: {
    MediaStreams: [
      {
        Type: "Subtitle",
        DeliveryMethod: "External",
        Index: 2,
        Codec: "subrip",
        DeliveryUrl: SUBTITLE,
      },
    ],
  },
  maxBitrate: { key: "Max", value: undefined },
  deviceId: "device",
  trickPlayData: { path: `${TRICKPLAY}/`, size: 1 },
  activityMetadata: {
    itemId: "item-1",
    title: "Show",
    subtitle: "",
    labels: {},
  },
  ...overrides,
});

const process = (): JobStatus =>
  ({
    id: "item-1",
    itemId: "item-1",
    item,
    inputUrl: record().inputUrl,
    deviceId: "device",
    progress: 40,
    bytesDownloaded: 1_000,
    status: "downloading",
    timestamp: new Date(),
    mediaSource: record().mediaSource,
    maxBitrate: record().maxBitrate,
  }) as JobStatus;

const processes = () => store.get(processesAtom);

beforeEach(() => {
  clearMmkv();
  parkedStore.reload();
  fakeFiles.clear();
  fakeFiles.add(...SIDECARS);
  jest.clearAllMocks();
  mockDownloader.enqueueDownload.mockResolvedValue(9);
  savePendingDownload(record());
  store.set(processesAtom, [process()]);
});

describe("parking a video download", () => {
  test("moves its record out of upstream's store, cancels the transfer and keeps its files", () => {
    expect(parkVideo("item-1", "user")).toBe(true);

    // The engine's error handler finds no record for the cancellation, so it
    // neither deletes the files nor shows a failure.
    expect(getPendingDownload("item-1")).toBeUndefined();
    expect(mockDownloader.cancelDownload).toHaveBeenCalledWith(7);
    expect(processes()).toEqual([]);
    expect(fakeFiles.remaining()).toEqual(SIDECARS);
    expect(parkedStore.list()).toEqual([
      expect.objectContaining({
        itemId: "item-1",
        reason: "user",
        bytesDone: 1_000,
      }),
    ]);
  });

  test("outlives the app being killed", () => {
    parkVideo("item-1", "wifi");
    parkedStore.reload();
    expect(parkedStore.has("item-1")).toBe(true);
    expect(parkedStore.list()[0].reason).toBe("wifi");
  });

  // The started event can beat the engine's own bookkeeping of the task id.
  test("cancels the task a started event names when the record has none yet", () => {
    savePendingDownload(record({ status: "queued", taskId: undefined }));
    parkVideo("item-1", "wifi", 12);
    expect(mockDownloader.cancelDownload).toHaveBeenCalledWith(12);
  });

  // No task id yet (a transcode waiting for a slot, or one native began
  // before JS heard): native cancels it by URL, so no orphan task is left to
  // download beside the resumed one.
  test("cancels by URL a download whose task id it does not know", () => {
    savePendingDownload(record({ status: "queued", taskId: undefined }));
    parkVideo("item-1", "user");
    expect(mockDownloader.cancelDownload).not.toHaveBeenCalled();
    expect(mockDownloader.cancelQueuedDownload).toHaveBeenCalledWith(
      record().inputUrl,
    );
  });

  test("a start still writing its assets has nothing to park", () => {
    savePendingDownload(record({ itemId: "other" }));
    expect(parkVideo("missing", "user")).toBe(false);
  });

  test("a user's pause outranks Pause all and the Wi-Fi rule", () => {
    parkVideo("item-1", "wifi");
    parkVideo("item-1", "user");
    expect(parkedStore.list()[0].reason).toBe("user");
    parkVideo("item-1", "all");
    expect(parkedStore.list()[0].reason).toBe("user");
  });
});

describe("resuming a parked video download", () => {
  test("gives the record back to upstream and the download back to native", async () => {
    parkVideo("item-1", "user");

    expect(await resumeVideo("item-1")).toBe(true);

    expect(mockDownloader.enqueueDownload).toHaveBeenCalledWith(
      record().inputUrl,
      "/documents/show_s01e01.mp4",
      record().activityMetadata,
      undefined,
    );
    expect(getPendingDownload("item-1")).toMatchObject({
      status: "downloading",
      taskId: 9,
    });
    expect(processes()).toEqual([
      expect.objectContaining({ id: "item-1", status: "downloading" }),
    ]);
    expect(parkedStore.has("item-1")).toBe(false);
  });

  test("a download started again while parked keeps its new record and files", async () => {
    parkVideo("item-1", "user");
    savePendingDownload(record({ taskId: 30 }));

    expect(await resumeVideo("item-1")).toBe(false);
    expect(mockDownloader.enqueueDownload).not.toHaveBeenCalled();
    expect(getPendingDownload("item-1")?.taskId).toBe(30);
    expect(fakeFiles.remaining()).toEqual(SIDECARS);
  });

  test("a resume native refuses goes back to paused, off the network", async () => {
    parkVideo("item-1", "wifi");
    mockDownloader.enqueueDownload.mockRejectedValue(new Error("no"));

    expect(await resumeVideo("item-1")).toBe(false);
    expect(getPendingDownload("item-1")).toBeUndefined();
    expect(processes()).toEqual([]);
    expect(parkedStore.list()[0].reason).toBe("user");
  });

  test("forgets a parked copy once the item is started again", () => {
    parkVideo("item-1", "user");
    savePendingDownload(record({ taskId: 30 }));
    forgetParkedIfRestarted();
    expect(parkedStore.has("item-1")).toBe(false);
  });
});

describe("cancelling a parked video download", () => {
  test("deletes what its start wrote", () => {
    parkVideo("item-1", "user");
    cancelParkedVideo("item-1");
    expect(parkedStore.has("item-1")).toBe(false);
    expect(fakeFiles.remaining()).toEqual([]);
  });
});
