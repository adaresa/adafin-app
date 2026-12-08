import type { NetInfoState } from "@react-native-community/netinfo";
import { parkReason, planNetwork, videoRule, wifiSettled } from "./cellular";

const wifi = { type: "wifi", isConnected: true, details: {} } as NetInfoState;
const cellular = {
  type: "cellular",
  isConnected: true,
  details: {},
} as NetInfoState;
// Low Data Mode, or a hotspot the system calls expensive.
const expensiveWifi = {
  type: "wifi",
  isConnected: true,
  details: { isConnectionExpensive: true },
} as NetInfoState;

describe("the cellular rule for video", () => {
  test("holds video on cellular and expensive networks when cellular is off", () => {
    expect(
      videoRule({ allowCellular: false, pausedAll: false, network: cellular })
        .wifiHold,
    ).toBe(true);
    expect(
      videoRule({
        allowCellular: false,
        pausedAll: false,
        network: expensiveWifi,
      }).wifiHold,
    ).toBe(true);
    expect(
      videoRule({ allowCellular: false, pausedAll: false, network: wifi })
        .wifiHold,
    ).toBe(false);
    expect(
      videoRule({ allowCellular: true, pausedAll: false, network: cellular })
        .wifiHold,
    ).toBe(false);
  });

  test("the hub parks for the Wi-Fi rule only where native cannot hold the task", () => {
    const held = { pausedAll: false, wifiHold: true };
    expect(parkReason(held, false)).toBe("wifi");
    expect(parkReason(held, true)).toBeUndefined();
    // Pause all always parks: native has no pause.
    expect(parkReason({ pausedAll: true, wifiHold: true }, true)).toBe("all");
    expect(parkReason({ pausedAll: false, wifiHold: false }, false)).toBe(
      undefined,
    );
  });
});

describe("the network plan", () => {
  const base = {
    nativeRule: false,
    active: ["A", "B"],
    parked: [] as { itemId: string; reason: "user" | "all" | "wifi" }[],
    cellularChanged: false,
    metered: false,
  };

  test("on cellular without the native rule, every active download comes off for Wi-Fi", () => {
    const plan = planNetwork({
      ...base,
      rule: { pausedAll: false, wifiHold: true },
      metered: true,
    });
    expect(plan.park).toEqual({ itemIds: ["A", "B"], reason: "wifi" });
    expect(plan.resume).toEqual([]);
  });

  test("with the native rule, cellular leaves them to native", () => {
    const plan = planNetwork({
      ...base,
      nativeRule: true,
      rule: { pausedAll: false, wifiHold: true },
      metered: true,
    });
    expect(plan).toEqual({ park: undefined, resume: [], restart: [] });
  });

  test("back on Wi-Fi, what the rule or Pause all parked comes back; a user's pause stays", () => {
    const plan = planNetwork({
      ...base,
      active: [],
      rule: { pausedAll: false, wifiHold: false },
      parked: [
        { itemId: "W", reason: "wifi" },
        { itemId: "P", reason: "all" },
        { itemId: "U", reason: "user" },
      ],
    });
    expect(plan.resume).toEqual(["W", "P"]);
    expect(plan.park).toBeUndefined();
  });

  test("Pause all parks everything active and resumes nothing", () => {
    const plan = planNetwork({
      ...base,
      rule: { pausedAll: true, wifiHold: false },
      parked: [{ itemId: "W", reason: "wifi" }],
    });
    expect(plan.park).toEqual({ itemIds: ["A", "B"], reason: "all" });
    expect(plan.resume).toEqual([]);
  });

  // A task keeps the rule it began with: turning cellular on while one waits
  // on cellular has to begin it again, or it waits for Wi-Fi regardless.
  test("with the native rule, a changed setting on a metered network restarts the running tasks", () => {
    const plan = planNetwork({
      ...base,
      nativeRule: true,
      rule: { pausedAll: false, wifiHold: false },
      cellularChanged: true,
      metered: true,
    });
    expect(plan.restart).toEqual(["A", "B"]);
    // On Wi-Fi the old rule changes nothing for the one transferring, but the
    // ones still waiting in the session would carry it off Wi-Fi.
    expect(
      planNetwork({
        ...base,
        nativeRule: true,
        rule: { pausedAll: false, wifiHold: false },
        cellularChanged: true,
        metered: false,
        waiting: ["B"],
      }).restart,
    ).toEqual(["B"]);
    // Nothing to restart for the JS guard: it parks and resumes instead.
    expect(
      planNetwork({
        ...base,
        rule: { pausedAll: false, wifiHold: false },
        cellularChanged: true,
        metered: true,
      }).restart,
    ).toEqual([]);
  });
});

// A video download restarted from 0 at 29% on Wi-Fi: a moment of
// "metered" from NetInfo parked it and the next event put it back.
describe("a metered flicker", () => {
  test("is not acted on until it lasts", () => {
    expect(wifiSettled(null, 10_000, 3_000)).toBe(false);
    expect(wifiSettled(9_000, 10_000, 3_000)).toBe(false);
    expect(wifiSettled(7_000, 10_000, 3_000)).toBe(true);
  });

  test("neither parks nor puts back before it settles", () => {
    const plan = planNetwork({
      rule: { pausedAll: false, wifiHold: true },
      nativeRule: false,
      active: ["A"],
      parked: [{ itemId: "W", reason: "wifi" }],
      cellularChanged: false,
      metered: true,
      wifiSettled: false,
    });
    expect(plan).toEqual({ park: undefined, resume: [], restart: [] });
  });

  test("Pause all is not delayed", () => {
    const plan = planNetwork({
      rule: { pausedAll: true, wifiHold: true },
      nativeRule: false,
      active: ["A"],
      parked: [],
      cellularChanged: false,
      metered: true,
      wifiSettled: false,
    });
    expect(plan.park).toEqual({ itemIds: ["A"], reason: "all" });
  });
});
