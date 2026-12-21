import { heldStatus } from "./heldVideo";

describe("heldStatus", () => {
  test.each([
    ["paused by the user", { reason: "user" }, undefined, "paused"],
    ["held by Pause all", { reason: "all" }, undefined, "paused"],
    ["parked off Wi-Fi", { reason: "wifi" }, undefined, "waitingForWifi"],
    ["failed", undefined, {}, "failed"],
    ["failed off Wi-Fi", undefined, { waitsFor: "wifi" }, "waitingForWifi"],
    ["failed offline", undefined, { waitsFor: "network" }, "queued"],
    ["paused after a failure", { reason: "user" }, {}, "paused"],
    ["unknown to the hub", undefined, undefined, undefined],
  ] as const)("%s", (_, parked, failed, status) => {
    expect(heldStatus(parked, failed)).toBe(status);
  });
});
