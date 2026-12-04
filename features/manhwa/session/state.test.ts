import { isManhwaTabVisible } from "./state";

describe("isManhwaTabVisible", () => {
  test("never without the server offering manhwa", () => {
    expect(isManhwaTabVisible(false, "ready", "enabled")).toBe(false);
  });

  test.each([
    ["ready", undefined, true],
    ["unlinked", undefined, true],
    ["not_enabled", "enabled", false],
    ["denied", "enabled", false],
    // Unavailable shows the tab with its retry state...
    ["unavailable", undefined, true],
    ["unavailable", "enabled", true],
    // ...unless this profile was last refused.
    ["unavailable", "not_enabled", false],
    // Before the first answer: as last time, hidden for a profile never seen.
    ["connecting", "enabled", true],
    ["connecting", "not_enabled", false],
    ["connecting", undefined, false],
  ] as const)("%s, last known %s → %s", (state, lastKnown, visible) => {
    expect(isManhwaTabVisible(true, state, lastKnown)).toBe(visible);
  });
});
