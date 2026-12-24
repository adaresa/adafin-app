import { Platform } from "react-native";
import { clearMmkv } from "@/test-utils/mmkv";

const mockDownloader = {
  getActiveDownloads: jest.fn(),
  enqueueDownload: jest.fn(),
  cancelQueuedDownload: jest.fn(),
  cancelDownload: jest.fn(),
};
jest.mock("@/modules", () => ({
  get BackgroundDownloader() {
    return mockDownloader;
  },
}));

import {
  getPendingDownload,
  type PendingDownload,
  savePendingDownload,
} from "../pendingDownloads";
import { reconcilePendingDownloads } from "./useDownloadReconciliation";

const record = (
  itemId: string,
  overrides: Partial<PendingDownload> = {},
): PendingDownload => ({
  itemId,
  status: "downloading",
  taskId: 4,
  enqueuedAt: "2026-12-08T10:00:00Z",
  inputUrl: `https://jf.example.com/Videos/${itemId}/stream`,
  videoFileName: `${itemId}.mp4`,
  item: { Id: itemId, Name: itemId },
  mediaSource: {},
  maxBitrate: { key: "Max", value: undefined },
  deviceId: "device",
  ...overrides,
});

const reconcile = async () => {
  const setProcesses = jest.fn();
  await reconcilePendingDownloads({ setProcesses, settleWaitMs: 0 });
  return setProcesses;
};

describe("reconciling downloads a previous run left", () => {
  const os = Platform.OS;
  beforeEach(() => {
    clearMmkv();
    jest.clearAllMocks();
    mockDownloader.getActiveDownloads.mockResolvedValue([]);
    mockDownloader.enqueueDownload.mockResolvedValue(11);
  });
  afterEach(() => {
    Platform.OS = os;
  });

  // A force quit cancels every iOS task, running ones too: the queue must
  // survive it instead of being dropped with its files.
  test("on iOS a running download native no longer has is queued again", async () => {
    Platform.OS = "ios";
    savePendingDownload(record("E1"));
    const setProcesses = await reconcile();
    expect(setProcesses).toHaveBeenCalled();
    expect(mockDownloader.enqueueDownload).toHaveBeenCalledWith(
      record("E1").inputUrl,
      expect.stringContaining("E1.mp4"),
      undefined,
      undefined,
    );
    expect(getPendingDownload("E1")).toMatchObject({
      status: "downloading",
      taskId: 11,
    });
  });

  test("a transcode that has to wait for a slot is kept as queued", async () => {
    Platform.OS = "ios";
    mockDownloader.enqueueDownload.mockResolvedValue(-1);
    savePendingDownload(record("E2"));
    const setProcesses = await reconcile();
    expect(setProcesses).toHaveBeenCalled();
    expect(getPendingDownload("E2")?.status).toBe("queued");
    expect(getPendingDownload("E2")?.taskId).toBeUndefined();
  });

  test("on Android a running download the process took with it starts over", async () => {
    Platform.OS = "android";
    savePendingDownload(record("E3"));
    const setProcesses = await reconcile();
    expect(setProcesses).toHaveBeenCalled();
    expect(mockDownloader.enqueueDownload).toHaveBeenCalledTimes(1);
    expect(getPendingDownload("E3")).toMatchObject({
      status: "downloading",
      taskId: 11,
    });
  });

  test("a failed native query queues nothing again and drops nothing", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockRejectedValue(new Error("no"));
    savePendingDownload(record("E5"));
    await reconcile();
    expect(mockDownloader.enqueueDownload).not.toHaveBeenCalled();
    expect(getPendingDownload("E5")).toMatchObject({ taskId: 4 });
  });

  // A completion delivered just after launch would otherwise race the re-queue.
  test("waits for a task native is still settling, then acts on what is left", async () => {
    Platform.OS = "ios";
    const settling = {
      taskId: 4,
      url: record("E6").inputUrl,
      itemId: "E6",
      state: "settling" as const,
    };
    mockDownloader.getActiveDownloads
      .mockResolvedValueOnce([settling])
      .mockResolvedValueOnce([]);
    savePendingDownload(record("E6"));
    await reconcile();
    expect(mockDownloader.getActiveDownloads).toHaveBeenCalledTimes(2);
    expect(mockDownloader.enqueueDownload).toHaveBeenCalledTimes(1);
  });

  test("one still settling after the wait is treated as gone", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockResolvedValue([
      {
        taskId: 4,
        url: record("E7").inputUrl,
        itemId: "E7",
        state: "settling",
      },
    ]);
    savePendingDownload(record("E7"));
    await reconcile();
    expect(mockDownloader.getActiveDownloads).toHaveBeenCalledTimes(6);
    expect(mockDownloader.enqueueDownload).toHaveBeenCalledTimes(1);
  });

  test("a settling entry no record claims is not waited for, and native forgets it", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockResolvedValue([
      {
        taskId: 5,
        url: "https://jf.example.com/x",
        itemId: "gone",
        state: "settling",
      },
    ]);
    savePendingDownload(record("E8"));
    await reconcile();
    expect(mockDownloader.getActiveDownloads).toHaveBeenCalledTimes(1);
    expect(mockDownloader.cancelDownload).toHaveBeenCalledWith(5);
    expect(mockDownloader.enqueueDownload).toHaveBeenCalledTimes(1);
  });

  test("one native still runs keeps its task", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockResolvedValue([
      { taskId: 4, url: record("E4").inputUrl, itemId: "E4", state: "running" },
    ]);
    savePendingDownload(record("E4"));
    const setProcesses = await reconcile();
    expect(setProcesses).toHaveBeenCalled();
    expect(mockDownloader.enqueueDownload).not.toHaveBeenCalled();
  });

  // One version was cancelled and another started, and the app was killed before
  // native had acted on either.
  test("a transfer of another version of the item is not taken for this one", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockResolvedValue([
      {
        taskId: 7,
        url: "",
        itemId: "E9",
        state: "running",
        destinationPath: "/documents/E9.source-1.mp4",
      },
    ]);
    savePendingDownload(
      record("E9", { videoFileName: "E9.source-2.mp4", taskId: undefined }),
    );
    await reconcile();
    expect(getPendingDownload("E9")).toMatchObject({ taskId: 11 });
  });

  // iOS can move the app's container with an update.
  test("a transfer is found again under an older name in an older container", async () => {
    Platform.OS = "ios";
    mockDownloader.getActiveDownloads.mockResolvedValue([
      {
        taskId: 8,
        url: "",
        itemId: "E10",
        state: "running",
        destinationPath: "/old-container/Documents/some_movie_1999.mp4",
      },
    ]);
    savePendingDownload(
      record("E10", { videoFileName: "some_movie_1999.mp4" }),
    );
    await reconcile();
    expect(mockDownloader.enqueueDownload).not.toHaveBeenCalled();
    expect(getPendingDownload("E10")).toMatchObject({ taskId: 8 });
  });

  test("a download started again while native answers keeps its own record", async () => {
    Platform.OS = "ios";
    const again = record("E11", {
      status: "queued",
      taskId: undefined,
      enqueuedAt: "2026-12-08T10:05:00Z",
      videoFileName: "E11.source-2.mp4",
    });
    mockDownloader.enqueueDownload.mockImplementation(async () => {
      savePendingDownload(again);
      return 12;
    });
    savePendingDownload(record("E11"));
    await reconcile();
    expect(getPendingDownload("E11")).toEqual(again);
  });
});
