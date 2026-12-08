import type { NetInfoState } from "@react-native-community/netinfo";
import {
  meteredRestart,
  mismatchedRule,
  parkReason,
  planNetwork,
  videoRule,
  wifiSettled,
} from "./cellular";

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
  };

  test("on cellular without the native rule, every active download comes off for Wi-Fi", () => {
    const plan = planNetwork({
      ...base,
      rule: { pausedAll: false, wifiHold: true },
    });
    expect(plan.park).toEqual({ itemIds: ["A", "B"], reason: "wifi" });
    expect(plan.resume).toEqual([]);
  });

  test("with the native rule, cellular leaves them to native", () => {
    const plan = planNetwork({
      ...base,
      nativeRule: true,
      rule: { pausedAll: false, wifiHold: true },
    });
    expect(plan).toEqual({
      park: undefined,
      resume: [],
      restartMismatched: false,
    });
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
  test("with the native rule, a changed setting restarts the tasks whose rule no longer matches", () => {
    expect(
      planNetwork({
        ...base,
        nativeRule: true,
        rule: { pausedAll: false, wifiHold: false },
        cellularChanged: true,
      }).restartMismatched,
    ).toBe(true);
    // Nothing to restart for the JS guard: it parks and resumes instead.
    expect(
      planNetwork({
        ...base,
        rule: { pausedAll: false, wifiHold: false },
        cellularChanged: true,
      }).restartMismatched,
    ).toBe(false);
  });

  // On Wi-Fi a task with bytes still carries its old rule onto cellular when
  // Wi-Fi goes, so bytes received don't spare it.
  test("the tasks to restart are those created with the other rule, bytes or not", () => {
    const tasks = [
      { taskId: 1, url: "a", itemId: "A", allowsCellular: true },
      { taskId: 2, url: "b", itemId: "B", allowsCellular: false },
      // Waiting for a transcode slot: it takes the rule when it begins.
      { taskId: -1, url: "c", itemId: "C", state: "queued" as const },
      // Music, and a task from a build that kept no rule.
      { taskId: 3, url: "d", allowsCellular: true },
      { taskId: 4, url: "e", itemId: "E" },
    ];
    expect(mismatchedRule(tasks, false, false)).toEqual(["A"]);
    expect(mismatchedRule(tasks, true, true)).toEqual(["B"]);
    // Allowing cellular on Wi-Fi: B runs there as it is, its bytes kept.
    expect(mismatchedRule(tasks, true, false)).toEqual([]);
  });

  test("a network turning metered restarts tasks held to Wi-Fi under the native rule", () => {
    expect(
      planNetwork({
        ...base,
        nativeRule: true,
        rule: { pausedAll: false, wifiHold: false },
        cellularChanged: false,
        becameMetered: true,
      }).restartMismatched,
    ).toBe(true);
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
      wifiSettled: false,
    });
    expect(plan).toEqual({
      park: undefined,
      resume: [],
      restartMismatched: false,
    });
  });

  test("Pause all is not delayed", () => {
    const plan = planNetwork({
      rule: { pausedAll: true, wifiHold: true },
      nativeRule: false,
      active: ["A"],
      parked: [],
      cellularChanged: false,
      wifiSettled: false,
    });
    expect(plan.park).toEqual({ itemIds: ["A"], reason: "all" });
  });
});

// Tasks held to Wi-Fi restart once per metered spell, after it has lasted: a
// moment's false report on Wi-Fi must not restart them from 0.
describe("the restart when the network turns metered", () => {
  const idle = { since: null, restarted: false };

  test("waits out the settle period, then is due once", () => {
    const first = meteredRestart(idle, true, 10_000, 3_000);
    expect(first).toMatchObject({ due: false, waitMs: 3_000 });
    const settled = meteredRestart(first.spell, true, 13_000, 3_000);
    expect(settled.due).toBe(true);
    expect(meteredRestart(settled.spell, true, 20_000, 3_000).due).toBe(false);
  });

  test("a brief metered report restarts nothing, and a new spell starts over", () => {
    const blip = meteredRestart(idle, true, 10_000, 3_000).spell;
    const wifi = meteredRestart(blip, false, 11_000, 3_000);
    expect(wifi.due).toBe(false);
    expect(meteredRestart(wifi.spell, true, 12_000, 3_000).due).toBe(false);
  });

  // A relaunch on cellular: tasks a previous run made on Wi-Fi keep its rule.
  test("a runtime that starts metered counts as turning metered", () => {
    const start = meteredRestart(idle, true, 0, 3_000);
    expect(meteredRestart(start.spell, true, 3_000, 3_000).due).toBe(true);
  });
});
