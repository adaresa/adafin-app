// Where links land in the shell, run through the linking Expo Router builds
// from the app's own routes (as utils/appLinking.test.ts does), and the
// account stack's titles against its route files. Lives outside app/ because
// Expo Router turns every file there into a route.
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { getLinkingConfig } from "expo-router/build/getLinkingConfig";
import { getRoutes } from "expo-router/build/getRoutes";
import requireContext from "expo-router/build/testing-library/require-context-ponyfill";
import { Platform } from "react-native";
import { stubReactNative } from "@/test-utils/reactNative";
import { ACCOUNT_SCREENS } from "./accountScreens";
import { DOWNLOADS_TAB } from "./routes";

const APP_DIR = path.join(__dirname, "..", "..", "app");
const ACCOUNT_DIR = path.join(APP_DIR, "(auth)", "(account)");
const TABS_DIR = path.join(APP_DIR, "(auth)", "(tabs)");
const NATIVE_ROUTE_FILE =
  /^(?:\.\/)(?!(?:(?:(?:.*\+api)|(?:\+html)|(?:\+middleware)))\.[tj]sx?$).*\.[tj]sx?$/;

const appLinking = () => {
  const files = requireContext(APP_DIR, true, NATIVE_ROUTE_FILE);
  const context = Object.assign(() => ({ default: () => null }), {
    keys: files.keys,
    resolve: (key: string) => key,
    id: "0",
  });
  const routes = getRoutes(context as never, {
    skipGenerated: true,
    ignoreEntryPoints: true,
    platform: Platform.OS,
    preserveRedirectAndRewrites: true,
  });
  if (!routes) throw new Error("No routes found in app/");
  return getLinkingConfig(routes, context as never, {
    metaOnly: true,
    skipGenerated: false,
    sitemap: true,
    notFound: true,
  });
};

type State = {
  index?: number;
  routes: { name: string; state?: State }[];
};

/**
 * The focused route names from the root down, for a path opened as a link or,
 * with `from`, pushed from the screen whose segments those are.
 */
const landing = (url: string, from?: string[]) => {
  const linking = appLinking();
  let level = linking.getStateFromPath?.(url, linking.config, from as never) as
    | State
    | undefined;
  const names: string[] = [];
  while (level) {
    const route = level.routes[level.index ?? level.routes.length - 1];
    if (route.name !== "__root") names.push(route.name);
    level = route.state;
  }
  return names;
};

beforeEach(() => {
  stubReactNative({ OS: "ios" });
});

describe("links into the shell", () => {
  // The account pages live outside the tabs, so a link or a
  // router.push("/settings/...") finds them; in a hidden tab, the tabs would
  // send it to Home.
  test.each([
    ["/settings", "settings"],
    ["/settings/network/page", "settings/network/page"],
    ["/settings/about/page", "settings/about/page"],
    ["/sessions", "sessions/index"],
    ["/account", "account"],
  ])("%s opens in the account stack", (url, screen) => {
    expect(landing(url)).toEqual(["(auth)/(account)", screen]);
  });

  // The account stack has no index, so nothing in it answers "/": a bare
  // launch reaches the tabs, whose index sends it on to Home.
  test("a bare launch still opens the tabs", () => {
    expect(landing("/")[0]).toBe("(auth)/(tabs)");
  });

  // In a browser every tab has an address of its own, for a reload to come back to.
  test.each([
    ["/watch", "(libraries)", "watch"],
    ["/read", "(manhwa)", "read"],
    ["/search", "(search)", "search"],
  ])("%s opens its tab", (url, tab, screen) => {
    expect(landing(url)).toEqual(["(auth)/(tabs)", tab, screen]);
  });

  // The app pushes these by URL from all over (Home's intro sheet, the
  // notification link, the Streamystats prompt): from a tab too.
  test.each([
    ["/settings", "settings"],
    ["/settings/notifications/page", "settings/notifications/page"],
    ["/companion-login", "companion-login"],
  ])("%s pushed from a tab opens in the account stack", (url, screen) => {
    expect(landing(url, ["(auth)", "(tabs)", "(home)"])).toEqual([
      "(auth)/(account)",
      screen,
    ]);
  });

  // A downloaded movie or series opens in the Downloads tab itself.
  test.each([
    ["/series/1", "series/[id]"],
    ["/items/page", "items/page"],
  ])("%s from Downloads stays in Downloads", (url, screen) => {
    expect(landing(url, ["(auth)", "(tabs)", DOWNLOADS_TAB])).toEqual([
      "(auth)/(tabs)",
      DOWNLOADS_TAB,
      screen,
    ]);
  });

  test("an old link to More's Favorites opens in a tab that is shown", () => {
    const [, tab] = landing("/favorites");
    expect(tab).not.toBe("(more)");
  });
});

/** Route names under a folder, as the stack names them: "settings/logs/page". */
const routeFiles = (dir: string, prefix = ""): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      return routeFiles(full, `${prefix}${entry}/`);
    }
    const name = entry.replace(/\.tsx?$/, "");
    // A platform file (settings.tv.tsx) is the same route as its base.
    if (name === "_layout" || /\.(tv|ios|android|web)$/.test(name)) return [];
    return [`${prefix}${name}`];
  });

describe("the account stack", () => {
  const files = routeFiles(ACCOUNT_DIR);

  // A new settings page fails here until it has a title in accountScreens.ts.
  test("every page has a title entry, and every entry a page", () => {
    expect(files.filter((name) => !(name in ACCOUNT_SCREENS))).toEqual([]);
    expect(
      Object.keys(ACCOUNT_SCREENS).filter((name) => !files.includes(name)),
    ).toEqual([]);
  });

  test("has no index, which would answer the launch URL", () => {
    expect(
      files.filter((name) => /(^|\/)index$/.test(name) && !name.includes("/")),
    ).toEqual([]);
  });
});

// A shared route pushed from outside the tabs opens in the alphabetically
// first tab group, so (home) must stay first.
test("no tab group sorts before (home), Downloads' included", () => {
  const groups = readdirSync(TABS_DIR)
    .filter((name) => name.startsWith("(") && !name.includes(","))
    .sort();
  expect(groups[0]).toBe("(home)");
  expect(groups).toContain(DOWNLOADS_TAB);
});
