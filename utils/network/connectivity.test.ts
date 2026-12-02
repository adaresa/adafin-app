import { isDeviceOnline, readsFromServer } from "./connectivity";

describe("isDeviceOnline", () => {
  test("no network is offline, whatever the last probe said", () => {
    expect(isDeviceOnline({ isConnected: false, serverConnected: true })).toBe(
      false,
    );
  });

  test("a server that did not answer is offline", () => {
    expect(isDeviceOnline({ isConnected: true, serverConnected: false })).toBe(
      false,
    );
  });

  test("a network and no probe answer yet counts as online", () => {
    expect(isDeviceOnline({ isConnected: true, serverConnected: null })).toBe(
      true,
    );
    expect(isDeviceOnline({ isConnected: true, serverConnected: true })).toBe(
      true,
    );
  });
});

describe("readsFromServer", () => {
  // M15: in airplane mode the session stayed "ready" until a request failed,
  // and the reader offered chapter steps and downloads it could not reach.
  test("a ready session on a device gone offline reads the downloads", () => {
    expect(readsFromServer("ready", false)).toBe(false);
  });

  test("a ready session online reads the server", () => {
    expect(readsFromServer("ready", true)).toBe(true);
  });

  test("any other session state reads the downloads", () => {
    for (const state of [
      "connecting",
      "unavailable",
      "unlinked",
      "not_enabled",
      "denied",
    ] as const) {
      expect(readsFromServer(state, true)).toBe(false);
    }
  });
});
