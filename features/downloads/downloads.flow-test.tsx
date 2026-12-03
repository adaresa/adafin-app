/**
 * Flow: downloading a video and playing it offline, against the flow test
 * server (`bun run e2e:flows:up`, then `bun run test:flows`). The download
 * engine runs whole over the test's network (`test-utils/flows/network.ts`)
 * with a stand-in native downloader (`downloader.ts`); offline, the app's
 * requests fail as on a phone with no connection.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import ItemPage from "@/app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/items/page";
import DirectPlayerPage from "@/app/(auth)/player/direct-player";
import { OfflineProgressSync } from "@/components/OfflineProgressSync";
import { DownloadsHubHost } from "@/features/downloads/DownloadsHubHost";
import { DownloadsScreen } from "@/features/downloads/DownloadsScreen";
import { DownloadProvider } from "@/providers/DownloadProvider";
import {
  clearAllDownloadedItems,
  getDownloadedItemById,
} from "@/providers/Downloads/database";
import { router } from "@/test-utils/expoRouter";
import { renderWithSession } from "@/test-utils/flows/app";
import { fakeDownloader } from "@/test-utils/flows/downloader";
import { network } from "@/test-utils/flows/network";
import { fakePlayer } from "@/test-utils/flows/player";
import { route } from "@/test-utils/flows/route";
import { flowServer, onServer } from "@/test-utils/flows/server";
import {
  resetVideoUserData,
  startSignedIn,
  userData,
} from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";

jest.mock(
  "expo-router",
  () => jest.requireActual("@/test-utils/flows/route").expoRouterModule,
);
jest.mock(
  "@/modules/mpv-player/src/MpvPlayerView",
  () => jest.requireActual("@/test-utils/flows/player").mpvPlayerViewModule,
);
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
jest.mock("@/providers/IntroSheetProvider", () => ({
  useIntroSheet: () => ({ showIntro: () => {} }),
}));

const server = flowServer();
const SECOND_TICKS = 10_000_000;
const movie = server.movies["Flow Movie"];

let session: Awaited<ReturnType<typeof startSignedIn>> | undefined;
const views: { unmount: () => Promise<void> }[] = [];

/**
 * A screen of the app, signed in, inside the downloads engine as the root
 * layout mounts it: the provider, the hub's rules and the offline sync.
 */
const show = async (page: ReactElement) => {
  session ??= await startSignedIn();
  const rendered = await renderWithSession(
    <DownloadProvider>
      <DownloadsHubHost />
      <OfflineProgressSync />
      {page}
    </DownloadProvider>,
  );
  views.push(rendered.view);
  return rendered;
};

/** Leaves the screen on top. */
const close = async () => {
  await views.pop()?.unmount();
};

/** Where the last press went, opened as the next screen's route. */
const follow = () => {
  const [href] = router.push.mock.calls.at(-1) ?? [];
  router.push.mockClear();
  if (typeof href === "string") {
    route.open(route.paramsOf(href));
    return href.split("?")[0];
  }
  const { pathname, params } = href as {
    pathname: string;
    params: Record<string, string>;
  };
  route.open(params);
  return pathname;
};

/** Downloads `itemId` from its page, as the download button and its sheet do. */
const downloadFromItemPage = async (itemId: string) => {
  route.open({ id: itemId });
  await show(<ItemPage />);
  await fireEvent.press(
    await screen.findByRole("button", { name: "adafin.design.download" }),
  );
  // The sheet's words come from the app's own i18n, which the downloads
  // engine loads, in English.
  await fireEvent.press(await screen.findByText("Download"));
  await waitFor(() =>
    expect(fakeDownloader.transfers().map((job) => job.state)).toEqual([
      "done",
    ]),
  );
  await close();
};

beforeEach(() => resetVideoUserData());

afterEach(async () => {
  while (views.length > 0) await close();
  await fakeDownloader.reset();
  // The downloads database keeps a copy in memory as well as in storage.
  clearAllDownloadedItems();
  await session?.end();
  session = undefined;
  fakePlayer.reset();
  route.reset();
  clearMmkv();
});

test("a film downloaded from its page comes whole from the server", async () => {
  await downloadFromItemPage(movie.id);

  const [transfer] = fakeDownloader.transfers();
  expect(transfer.itemId).toBe(movie.id);
  expect(transfer.url).toContain(movie.id);
  expect(transfer.contentType).toMatch(/^video\//);
  expect(transfer.bytes).toBeGreaterThan(0);
  expect(transfer.bytes).toBe(transfer.total);
});

/**
 * Offline from Downloads to the player and back: the film opens from the
 * phone, plays its file to `seconds` and is left. Returns the file's path.
 */
const playOffline = async (seconds: number) => {
  await downloadFromItemPage(movie.id);
  const [{ destination }] = fakeDownloader.transfers();
  await network.goOffline();

  await show(<DownloadsScreen />);
  await fireEvent.press(
    await screen.findByRole("button", { name: /^Flow Movie/ }),
  );
  expect(follow()).toBe("/items/page");
  await close();

  await show(<ItemPage />);
  await fireEvent.press(
    await screen.findByRole("button", { name: "adafin.detail.play" }),
  );
  await waitFor(() => expect(router.push).toHaveBeenCalled());
  expect(follow()).toBe("/player/direct-player");
  await close();

  await show(<DirectPlayerPage />);
  await screen.findByTestId("native-video-view");
  fakePlayer.durationSeconds = (movie.runTimeTicks ?? 0) / SECOND_TICKS;
  const source = fakePlayer.source();
  await fakePlayer.start();
  await fakePlayer.playTo(seconds);
  await route.back();
  await close();
  // Back on Downloads, still offline.
  await show(<DownloadsScreen />);
  return { destination, source };
};

/** Where the phone's copy of the film says it got to. */
const keptOnPhone = () =>
  getDownloadedItemById(movie.id)?.item.UserData?.PlaybackPositionTicks;

test("offline, Downloads opens the film, it plays from the phone, and its progress reaches the server once back online", async () => {
  const { destination, source } = await playOffline(24);

  expect(source.url).toContain(destination);
  // The phone keeps where the film got to, as of its last progress report
  // (every 10 s); the server has not heard of it.
  const kept = keptOnPhone() ?? 0;
  expect(kept).toBeGreaterThanOrEqual(14 * SECOND_TICKS);
  expect(kept).toBeLessThanOrEqual(24 * SECOND_TICKS);
  expect((await userData(movie.id)).PlaybackPositionTicks).toBe(0);

  await network.goOnline();
  await onServer(async () =>
    expect((await userData(movie.id)).PlaybackPositionTicks).toBe(kept),
  );
});

// Known bug: leaving the player offline reports no stop (the report needs a
// connection) and saves nothing to the download, so the phone keeps the last
// 10 s heartbeat rather than where the film was left. Passes while the bug is
// there; turn it into a plain test once it is fixed.
test.failing("offline, leaving the player keeps where the film was left", async () => {
  await playOffline(24);

  expect(keptOnPhone()).toBe(24 * SECOND_TICKS);
});
