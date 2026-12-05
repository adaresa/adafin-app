/**
 * Flow: asking for a film the library lacks, against the flow test server's
 * Seerr (`bun run e2e:flows:up`, then `bun run test:flows`). The Seerr
 * settings screen signs in with the Jellyfin session, Search finds the title
 * in Seerr's catalogue, and the request sheet sends it; what Seerr holds is
 * read back as its administrator. Seerr looks titles up on TMDB, so this
 * flow needs the internet.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SearchScreen } from "@/features/search/SearchScreen";
import { SeerrSettings } from "@/features/settings/Seerr";
import { renderWithSession } from "@/test-utils/flows/app";
import { route } from "@/test-utils/flows/route";
import {
  clearSeerrRequests,
  seerrRequests,
  seerrSearch,
} from "@/test-utils/flows/seerr";
import { FLOW_WAIT_MS, flowServer, onServer } from "@/test-utils/flows/server";
import { startSignedIn } from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";

jest.mock(
  "expo-router",
  () => jest.requireActual("@/test-utils/flows/route").expoRouterModule,
);
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);

const server = flowServer();
/** A film on TMDB that the test library does not hold. */
const FILM = { title: "Big Buck Bunny", tmdbId: 10378 };

let session: Awaited<ReturnType<typeof startSignedIn>> | undefined;
let seerrSignedIn = false;
const views: { unmount: () => Promise<void> }[] = [];

const show = async (page: ReactElement) => {
  session ??= await startSignedIn();
  const rendered = await renderWithSession(page);
  views.push(rendered.view);
  return rendered;
};

const close = async () => {
  await views.pop()?.unmount();
};

/** Signs in to Seerr from its settings screen, with the Jellyfin session. */
const signInToSeerr = async () => {
  await show(<SeerrSettings />);
  await fireEvent.changeText(
    await screen.findByPlaceholderText(
      "home.settings.plugins.seerr.server_url_placeholder",
    ),
    server.seerrUrl,
  );
  await fireEvent.press(
    await screen.findByText("home.settings.plugins.seerr.login_button"),
  );
  // Signed in, the screen offers to forget the server instead.
  await screen.findByText(
    "home.settings.plugins.seerr.reset_seerr_config_button",
    {},
    { timeout: FLOW_WAIT_MS },
  );
  seerrSignedIn = true;
  await close();
};

/**
 * Forgets Seerr from its settings screen, as the user does. The app keeps the
 * Seerr user in memory too, so this, not clearing storage, ends it.
 */
const signOutOfSeerr = async () => {
  await show(<SeerrSettings />);
  await fireEvent.press(
    await screen.findByText(
      "home.settings.plugins.seerr.reset_seerr_config_button",
    ),
  );
  await screen.findByPlaceholderText(
    "home.settings.plugins.seerr.server_url_placeholder",
  );
  seerrSignedIn = false;
  await close();
};

/** Search, with `query` typed into its field. */
const search = async (query: string) => {
  await show(<SearchScreen />);
  await fireEvent.changeText(
    screen.getByLabelText(/^adafin\.search\.placeholder/),
    query,
  );
};

beforeAll(async () => {
  // Seerr's catalogue is TMDB's: say so plainly when it cannot be reached.
  const found = await seerrSearch(FILM.title).catch(() => []);
  if (!found.some((title) => title.id === FILM.tmdbId)) {
    throw new Error(
      "The flow server's Seerr cannot find titles on TMDB: this flow needs the internet",
    );
  }
});

beforeEach(() => clearSeerrRequests());

afterEach(async () => {
  while (views.length > 0) await close();
  if (seerrSignedIn) await signOutOfSeerr();
  await session?.end();
  session = undefined;
  route.reset();
  clearMmkv();
  await clearSeerrRequests();
});

test("signed in to Seerr, Search offers a film the library lacks", async () => {
  await signInToSeerr();

  await search(FILM.title);

  await screen.findByText(
    "adafin.search.not_in_library",
    {},
    { timeout: FLOW_WAIT_MS },
  );
  expect(
    screen.getAllByRole("button", {
      name: new RegExp(`^${FILM.title}, adafin\\.media\\.kind_movie · 2008`),
    }),
  ).not.toHaveLength(0);
});

test("requesting it from the sheet puts the request on Seerr, by the signed-in user", async () => {
  await signInToSeerr();
  await search(FILM.title);
  const [requestTitle] = await screen.findAllByRole(
    "button",
    { name: "adafin.search.request_title" },
    { timeout: FLOW_WAIT_MS },
  );

  await fireEvent.press(requestTitle);
  // The sheet's own Request, below the result rows' buttons of that name.
  const sheetRequest = await waitFor(() =>
    screen.getAllByRole("button", { name: "adafin.search.request" }).at(-1),
  );
  await fireEvent.press(sheetRequest!);

  await onServer(async () => {
    const [request] = await seerrRequests();
    expect(request).toMatchObject({
      type: "movie",
      media: { tmdbId: FILM.tmdbId },
      requestedBy: { jellyfinUsername: server.users.root.name },
    });
  });
});
