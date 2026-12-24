import { ACCOUNT_SCREENS } from "@/features/shell/accountScreens";
import { parentOf, SETTINGS_SECTIONS, sectionOf } from "./pages";

const paths = Object.keys(ACCOUNT_SCREENS).map(
  (name) => `/${name.replace(/\/index$/, "")}`,
);

test("every page a browser shows is a route of the account stack", () => {
  for (const { href } of SETTINGS_SECTIONS) expect(paths).toContain(href);
});

test("a page under a section belongs to it", () => {
  expect(sectionOf("/settings/about/license")?.href).toBe(
    "/settings/about/page",
  );
  expect(parentOf("/settings/about/license")).toBe("/settings/about/licenses");
});

// A new page has to be put on one side or the other.
test("only pages without a use in a browser are left out", () => {
  expect(paths.filter((path) => !sectionOf(path)).sort()).toEqual([
    "/account",
    "/companion-login",
    "/download-settings",
    "/settings/about/design-gallery",
    "/settings/about/perf-trace",
    "/settings/about/player",
    "/settings/advanced/audio-subtitles/page",
    "/settings/advanced/player/page",
    "/settings/advanced/streaming/page",
    "/settings/appearance/page",
    "/settings/logs/page",
    "/settings/music/page",
    "/settings/network/page",
    "/settings/notifications/page",
    "/settings/plugins/kefinTweaks/page",
    "/settings/plugins/marlin-search/page",
    "/settings/plugins/page",
    "/settings/plugins/seerr/page",
    "/settings/plugins/streamystats/page",
    "/switch-account",
  ]);
});
