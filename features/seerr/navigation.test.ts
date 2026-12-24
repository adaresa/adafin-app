import {
  SEERR_TAB_GROUPS,
  seerrTabGroup,
  seerrTabGroupOrHome,
} from "./navigation";

describe("seerrTabGroup", () => {
  test.each(SEERR_TAB_GROUPS)("accepts %s", (group) => {
    expect(seerrTabGroup(group)).toBe(group);
  });

  test("rejects (tv-settings), which never mounts the Seerr routes", () => {
    expect(seerrTabGroup("(tv-settings)")).toBeUndefined();
  });

  test("is undefined outside the tabs", () => {
    expect(seerrTabGroup(undefined)).toBeUndefined();
  });
});

describe("seerrTabGroupOrHome", () => {
  test("keeps a group that mounts the Seerr routes", () => {
    expect(seerrTabGroupOrHome("(more)")).toBe("(more)");
  });

  test("falls back to (home) outside them", () => {
    expect(seerrTabGroupOrHome("(tv-settings)")).toBe("(home)");
    expect(seerrTabGroupOrHome(undefined)).toBe("(home)");
  });
});
