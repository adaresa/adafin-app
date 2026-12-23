import { act, renderHook } from "@testing-library/react-native";
import { recordCapabilitiesAtom } from "@/utils/capabilities/atoms";
import {
  type CapabilitiesOutcome,
  parseCapabilitiesDocument,
} from "@/utils/capabilities/parse";
import { store } from "@/utils/store";
import { notificationPaths, useNotificationPaths } from "./notificationPaths";

const SERVER = "https://media.example.com/jellyfin";
const STREAMYFIN = {
  device: "/Streamyfin/device",
  mine: "/Streamyfin/v1/notifications/mine",
};
const ADAFIN = {
  device: "/adafin/v1/notifications/device",
  mine: "/adafin/v1/notifications/mine",
};

const answer = (outcome: CapabilitiesOutcome) =>
  store.set(recordCapabilitiesAtom, { serverUrl: SERVER, outcome });

const offering = (notifications: unknown): CapabilitiesOutcome => ({
  kind: "document",
  capabilities: parseCapabilitiesDocument(
    { schema: 1, features: { notifications } },
    `${SERVER}/adafin/v1/capabilities`,
  )!,
});

describe("where a server takes notification calls", () => {
  beforeEach(() => answer({ kind: "none" }));

  test("Streamyfin's plugin, until the server offers Adafin's", () => {
    expect(notificationPaths(undefined)).toEqual(STREAMYFIN);
    expect(notificationPaths(SERVER)).toEqual(STREAMYFIN);
    answer(offering({ api: 1, base: "notifications" }));
    expect(notificationPaths(SERVER)).toEqual(ADAFIN);
    expect(notificationPaths("https://other.example.com")).toEqual(STREAMYFIN);
  });

  test("not a newer api, or an address on another server", () => {
    answer(offering({ api: 2, base: "notifications" }));
    expect(notificationPaths(SERVER)).toEqual(STREAMYFIN);
    answer(offering({ api: 1, base: "https://elsewhere.example.com/n" }));
    expect(notificationPaths(SERVER)).toEqual(STREAMYFIN);
  });

  test("a screen follows the answer", async () => {
    const { result } = await renderHook(() => useNotificationPaths(SERVER));
    expect(result.current).toEqual(STREAMYFIN);
    await act(async () => answer(offering({ api: 1, base: "notifications" })));
    expect(result.current).toEqual(ADAFIN);
  });
});
