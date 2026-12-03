/**
 * Flow: playing a video, against the flow test server (`bun run e2e:flows:up`,
 * then `bun run test:flows`). Play starts from the item's page, the player page
 * negotiates the stream with the server, and a scripted native view plays it;
 * what the server recorded is read back as another device would see it.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import ItemPage from "@/app/(auth)/(tabs)/(home,libraries,search,more,tv-favorites,tv-watchlists)/items/page";
import DirectPlayerPage from "@/app/(auth)/player/direct-player";
import { router } from "@/test-utils/expoRouter";
import { renderWithSession } from "@/test-utils/flows/app";
import { network, testerFetch } from "@/test-utils/flows/network";
import { fakePlayer } from "@/test-utils/flows/player";
import { route } from "@/test-utils/flows/route";
import { flowServer, onServer } from "@/test-utils/flows/server";
import {
  appSessions,
  nextUp,
  resetVideoUserData,
  setUserData,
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
// Downloads are their own flow; here nothing is downloaded.
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);

const server = flowServer();
const SECOND_TICKS = 10_000_000;
const movie = server.movies["Flow Movie"];
const [firstEpisode, secondEpisode] = server.episodes;
/** A seeded video's length in seconds. */
const lengthOf = (item: { runTimeTicks?: number }) =>
  (item.runTimeTicks ?? 0) / SECOND_TICKS;

let session: Awaited<ReturnType<typeof startSignedIn>> | undefined;
const views: { unmount: () => Promise<void> }[] = [];

/** A screen of the app, signed in; it stays mounted until the test ends. */
const show = async (page: React.ReactElement) => {
  session ??= await startSignedIn();
  const rendered = await renderWithSession(page);
  views.push(rendered.view);
  return rendered;
};

/**
 * Presses the item page's main button (`adafin.detail.play`, or `.resume`
 * for a title in progress) and opens the player where it went.
 */
const playFromItemPage = async (
  itemId: string,
  button = "adafin.detail.play",
) => {
  route.open({ id: itemId });
  const page = await show(<ItemPage />);
  await fireEvent.press(await screen.findByRole("button", { name: button }));
  await waitFor(() => expect(router.push).toHaveBeenCalled());
  const href = String(router.push.mock.calls[0][0]);
  expect(href).toMatch(/^\/player\/direct-player\?/);
  await page.view.unmount();

  route.open(route.paramsOf(href));
  await show(<DirectPlayerPage />);
  await screen.findByTestId("native-video-view");
  return route.paramsOf(href);
};

/** The app's one session on the server, once it plays `itemId`. */
const nowPlaying = async (itemId: string) => {
  let playing: Awaited<ReturnType<typeof appSessions>>[number] | undefined;
  await onServer(async () => {
    playing = (await appSessions()).find(
      (candidate) => candidate.NowPlayingItem?.Id === itemId,
    );
    expect(playing).toBeDefined();
  });
  return playing as NonNullable<typeof playing>;
};

beforeEach(() => resetVideoUserData());

afterEach(async () => {
  for (const view of views.splice(0)) await view.unmount();
  await session?.end();
  session = undefined;
  fakePlayer.reset();
  route.reset();
  clearMmkv();
});

test("a film played from its page plays the server's stream and reports where it is", async () => {
  const params = await playFromItemPage(movie.id);
  expect(params.itemId).toBe(movie.id);

  // The player was handed a stream of this film that the server serves.
  const source = fakePlayer.source();
  expect(source.url).toContain(movie.id);
  const stream = await testerFetch(source.url, {
    headers: { ...source.headers, Range: "bytes=0-1023" },
  });
  expect([200, 206]).toContain(stream.status);
  expect(stream.headers.get("content-type")).toMatch(/^video\//);
  await stream.body?.cancel();

  fakePlayer.durationSeconds = lengthOf(movie);
  await fakePlayer.start();
  expect((await nowPlaying(movie.id)).PlayState?.IsPaused).toBe(false);

  // Progress goes out every 10 s of playing: the server is never further
  // behind than that.
  await fakePlayer.playTo(24);
  await onServer(async () =>
    expect(
      (await nowPlaying(movie.id)).PlayState?.PositionTicks,
    ).toBeGreaterThanOrEqual(14 * SECOND_TICKS),
  );
});

test("leaving the player stops the session and leaves the resume point on the server", async () => {
  await playFromItemPage(movie.id);
  fakePlayer.durationSeconds = lengthOf(movie);
  await fakePlayer.start();
  await nowPlaying(movie.id);
  await fakePlayer.playTo(24);

  await route.back();

  await onServer(async () =>
    expect((await userData(movie.id)).PlaybackPositionTicks).toBe(
      24 * SECOND_TICKS,
    ),
  );
  expect(fakePlayer.calls()).toContain("destroy");
  await onServer(async () => {
    const [left] = await appSessions();
    expect(left?.NowPlayingItem).toBeUndefined();
  });
});

test("a progress report still on its way when the player is left does not outlast the stop", async () => {
  await playFromItemPage(movie.id);
  fakePlayer.durationSeconds = lengthOf(movie);
  await fakePlayer.start();
  await nowPlaying(movie.id);
  await fakePlayer.playTo(14);
  await network.idle();
  // The 20 s heartbeat is slow to get through.
  const heartbeat = network.hold((url) =>
    url.includes("/Sessions/Playing/Progress"),
  );
  await fakePlayer.playTo(24);
  await heartbeat.held;

  await route.back();
  // Whatever left meanwhile has its answer before the heartbeat lands.
  await network.idle({ exceptHeld: true });
  await heartbeat.release();
  await network.idle();

  await onServer(async () => {
    const [left] = await appSessions();
    expect(left?.NowPlayingItem).toBeUndefined();
  });
  expect((await userData(movie.id)).PlaybackPositionTicks).toBe(
    24 * SECOND_TICKS,
  );
});

test("a progress tick after the player is left does not reach the server after the stop", async () => {
  await playFromItemPage(movie.id);
  fakePlayer.durationSeconds = lengthOf(movie);
  await fakePlayer.start();
  await nowPlaying(movie.id);
  await fakePlayer.playTo(14);
  await network.idle();

  await route.back();
  // The player still ticks between the stop and its unmount.
  await fakePlayer.playTo(34);
  await network.idle();

  await onServer(async () => {
    const [left] = await appSessions();
    expect(left?.NowPlayingItem).toBeUndefined();
  });
});

test("a film left part-way on another device plays on from there", async () => {
  await setUserData([movie.id], {
    PlaybackPositionTicks: 24 * SECOND_TICKS,
    LastPlayedDate: new Date().toISOString(),
  });

  const params = await playFromItemPage(movie.id, "adafin.detail.resume");

  expect(Number(params.playbackPosition)).toBe(24 * SECOND_TICKS);
  expect(fakePlayer.source().startPosition).toBe(24);
  expect((await nowPlaying(movie.id)).PlayState?.PositionTicks).toBe(
    24 * SECOND_TICKS,
  );
});

test("an episode watched to its end is played, and the next one is up", async () => {
  await playFromItemPage(firstEpisode.id);
  fakePlayer.durationSeconds = lengthOf(firstEpisode);
  await fakePlayer.start();
  await nowPlaying(firstEpisode.id);
  await fakePlayer.playTo(fakePlayer.durationSeconds, 2);

  await route.back();

  await onServer(async () =>
    expect((await userData(firstEpisode.id)).Played).toBe(true),
  );
  expect((await nextUp(server.series.id))?.Id).toBe(secondEpisode.id);
});
