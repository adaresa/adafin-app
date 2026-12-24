/**
 * Flow: Home, against the flow test server (`bun run e2e:flows:up`, then
 * `bun run test:flows`). The phone Home renders whole, from the server's
 * answers; what the user watched or read elsewhere is set on the server first.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { HomeScreen } from "@/features/home/HomeScreen";
import { continueHides } from "@/features/home/useContinueHides";
import {
  chooseAction,
  showActionSheetWithOptions,
} from "@/test-utils/actionSheet";
import { renderSignedIn } from "@/test-utils/flows/app";
import { resetReading, setChapterRead } from "@/test-utils/flows/manhwa";
import { cardTitles } from "@/test-utils/flows/screen";
import { flowServer, onServer } from "@/test-utils/flows/server";
import {
  resetVideoUserData,
  serverContinue,
  serverHasHomeFeed,
  setDateAdded,
  setUserData,
  unhideOnServer,
} from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";
import { serverKey } from "@/utils/capabilities/parse";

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
const HOUR_MS = 60 * 60 * 1000;
const hoursAgo = (hours: number) =>
  new Date(Date.now() - hours * HOUR_MS).toISOString();

const CONTINUE = "adafin.home.continue";
const RECENTLY_ADDED = "adafin.home.recently_added";

let app: Awaited<ReturnType<typeof renderSignedIn>> | undefined;
let restoreDates: (() => Promise<void>) | undefined;

beforeEach(async () => {
  await resetVideoUserData();
  await resetReading();
});

afterEach(async () => {
  await app?.end();
  app = undefined;
  await restoreDates?.();
  restoreDates = undefined;
  clearMmkv();
});

test("a first visit shows what the server recently added, and nothing to continue", async () => {
  app = await renderSignedIn(<HomeScreen />);

  await screen.findByText(RECENTLY_ADDED);
  expect(cardTitles(RECENTLY_ADDED).sort()).toEqual([
    "Flow Movie",
    "Flow Short",
    "Flow Show",
  ]);
  expect(screen.queryByText(CONTINUE)).toBeNull();
});

test("Continue holds what was left unfinished on other devices, newest first, under a hero with the show that has new episodes", async () => {
  await setUserData([server.movies["Flow Movie"].id], {
    PlaybackPositionTicks: 24 * SECOND_TICKS,
    LastPlayedDate: hoursAgo(3),
  });
  await setUserData([server.episodes[0].id], {
    Played: true,
    LastPlayedDate: hoursAgo(2),
  });
  // Both later episodes arrived after the show was watched. Said here, not
  // left to the seed: the server dates them from the files it keeps between
  // resets, so "after you watched" would otherwise depend on the clock.
  const [, crossing, departure] = server.episodes;
  restoreDates = await setDateAdded([crossing.id, departure.id], hoursAgo(1));
  await setChapterRead(server.manhwa.books[0].id, 2);

  app = await renderSignedIn(<HomeScreen />);

  // The chapter needs the manhwa session first, so the row fills in stages.
  await waitFor(() =>
    expect(cardTitles(CONTINUE)).toEqual(["Flow Manhwa", "Flow Movie"]),
  );
  // The show stands in the featured hero instead of the row: its two episodes
  // that arrived after the one watched are new.
  expect(
    screen.getByLabelText(/^adafin\.home\.hero_new_episodes, Flow Show/),
  ).toBeTruthy();
});

test("Remove from Continue leaves the title out, on every device when the server keeps hides", async () => {
  const movie = server.movies["Flow Movie"];
  const titleKey = `jellyfin:${movie.id}`;
  // A plugin before 1.3.0.0 has no Home feed: the hide stays on this device.
  const serverHides = await serverHasHomeFeed();
  await setUserData([movie.id], {
    PlaybackPositionTicks: 24 * SECOND_TICKS,
    LastPlayedDate: hoursAgo(1),
  });
  // Read last, so it stands in the featured hero and the film in the row.
  await setChapterRead(server.manhwa.books[0].id, 2);
  if (serverHides) {
    await onServer(async () =>
      expect(await serverContinue()).toContain("Flow Movie"),
    );
  }
  try {
    app = await renderSignedIn(<HomeScreen />);
    await waitFor(() => expect(cardTitles(CONTINUE)).toContain("Flow Movie"));

    // Its Continue card: Continue is drawn before Recently added.
    const [continueCard] = screen.getAllByLabelText(/^Flow Movie, /);
    fireEvent(continueCard, "longPress");
    const [{ options }] = showActionSheetWithOptions.mock.calls.at(-1);
    await act(async () =>
      chooseAction(options.indexOf("adafin.home.remove_from_continue")),
    );

    // Continue goes when its only card does.
    expect(screen.queryByText(CONTINUE)).toBeNull();
    if (serverHides) {
      await onServer(async () =>
        expect(await serverContinue()).not.toContain("Flow Movie"),
      );
    }
  } finally {
    await app?.end();
    app = undefined;
    if (serverHides) await unhideOnServer(titleKey);
    continueHides.unhide(
      { server: serverKey(server.url), userId: server.users.root.id },
      titleKey,
    );
  }
});
