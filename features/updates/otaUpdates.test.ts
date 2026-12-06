import {
  checkForUpdate,
  RECHECK_AFTER_MS,
  resetUpdateChecks,
  runningUpdate,
  updatesActive,
} from "./otaUpdates";

const mockUpdates = {
  isEnabled: true,
  channel: "preview" as string | null,
  runtimeVersion: "0123456789abcdef" as string | null,
  isEmbeddedLaunch: true,
  updateId: null as string | null,
  createdAt: null as Date | null,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
};

jest.mock("expo-updates", () => ({
  get isEnabled() {
    return mockUpdates.isEnabled;
  },
  get channel() {
    return mockUpdates.channel;
  },
  get runtimeVersion() {
    return mockUpdates.runtimeVersion;
  },
  get isEmbeddedLaunch() {
    return mockUpdates.isEmbeddedLaunch;
  },
  get updateId() {
    return mockUpdates.updateId;
  },
  get createdAt() {
    return mockUpdates.createdAt;
  },
  checkForUpdateAsync: () => mockUpdates.checkForUpdateAsync(),
  fetchUpdateAsync: () => mockUpdates.fetchUpdateAsync(),
  reloadAsync: () => mockUpdates.reloadAsync(),
}));

const mockErrorLog = jest.fn();
jest.mock("@/utils/log", () => ({
  writeInfoLog: jest.fn(),
  writeErrorLog: (...args: unknown[]) => mockErrorLog(...args),
}));

// The app reads the global __DEV__, which jest sets to true.
const devGlobal = globalThis as unknown as { __DEV__: boolean };
const dev = devGlobal.__DEV__;

beforeEach(() => {
  devGlobal.__DEV__ = false;
  Object.assign(mockUpdates, {
    isEnabled: true,
    channel: "preview",
    runtimeVersion: "0123456789abcdef",
    isEmbeddedLaunch: true,
    updateId: null,
    createdAt: null,
  });
  mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
  mockUpdates.fetchUpdateAsync.mockResolvedValue({ isNew: true });
  resetUpdateChecks();
});

afterAll(() => {
  devGlobal.__DEV__ = dev;
});

describe("updatesActive", () => {
  test("is on for a release build with a channel", () => {
    expect(updatesActive()).toBe(true);
  });

  test("is off for a build without a channel, as a local build", () => {
    mockUpdates.channel = null;
    expect(updatesActive()).toBe(false);
    mockUpdates.channel = "";
    expect(updatesActive()).toBe(false);
  });

  test("is off when expo-updates is off, as in a development build", () => {
    mockUpdates.isEnabled = false;
    expect(updatesActive()).toBe(false);
  });

  test("is off in development", () => {
    devGlobal.__DEV__ = true;
    expect(updatesActive()).toBe(false);
  });
});

describe("checkForUpdate", () => {
  test("downloads an available update and never reloads", async () => {
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });

    await checkForUpdate(true);

    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });

  test("downloads nothing when the channel has nothing newer", async () => {
    await checkForUpdate(true);

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  test("never asks the server from a build without a channel", async () => {
    mockUpdates.channel = null;

    await checkForUpdate(true);

    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  test("logs a failed check (offline) and carries on", async () => {
    mockUpdates.checkForUpdateAsync.mockRejectedValue(
      new Error("Network request failed"),
    );

    await expect(checkForUpdate(true)).resolves.toBeUndefined();

    expect(mockErrorLog).toHaveBeenCalledWith("Update check failed", {
      message: "Network request failed",
    });
  });

  test("a foreground return after a failed check tries again at once", async () => {
    mockUpdates.checkForUpdateAsync.mockRejectedValueOnce(new Error("offline"));
    await checkForUpdate(true);

    await checkForUpdate();

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  test("shares one check between calls made while it runs", async () => {
    const first = checkForUpdate(true);
    const second = checkForUpdate(true);

    await Promise.all([first, second]);

    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
  });

  test("a foreground return checks again only after the wait", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    await checkForUpdate(true);

    now.mockReturnValue(1_000_000 + RECHECK_AFTER_MS - 1);
    await checkForUpdate();
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + RECHECK_AFTER_MS);
    await checkForUpdate();
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });
});

describe("runningUpdate", () => {
  test("names a downloaded update by its short id, channel and runtime", () => {
    const createdAt = new Date("2026-12-06T10:00:00Z");
    Object.assign(mockUpdates, {
      isEmbeddedLaunch: false,
      updateId: "9f1c2d3e-aaaa-bbbb-cccc-000000000000",
      createdAt,
    });

    expect(runningUpdate()).toEqual({
      kind: "update",
      id: "9f1c2d3e",
      createdAt,
      channel: "preview",
      runtime: "01234567",
    });
  });

  test("says the build runs its own code before any update", () => {
    expect(runningUpdate()).toMatchObject({
      kind: "embedded",
      id: null,
      channel: "preview",
    });
  });

  test("says updates are off in a build without a channel", () => {
    mockUpdates.channel = null;
    expect(runningUpdate()).toMatchObject({ kind: "off", channel: null });
  });
});
