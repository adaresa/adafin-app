/**
 * Flow: the libraries (the Watch tab and a library's page), against the flow
 * test server (`bun run e2e:flows:up`, then `bun run test:flows`).
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { WatchLibraryScreen } from "@/features/watch/WatchLibraryScreen";
import { WatchScreen } from "@/features/watch/WatchScreen";
import { router } from "@/test-utils/expoRouter";
import { renderSignedIn } from "@/test-utils/flows/app";
import { cardTitles } from "@/test-utils/flows/screen";
import { flowServer } from "@/test-utils/flows/server";
import { resetVideoUserData } from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";

let mockParams: Record<string, string> = {};
// The unit double of expo-router, with the route's params and the header
// screens draw from their page.
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouter").expoRouterModule,
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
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

let app: Awaited<ReturnType<typeof renderSignedIn>> | undefined;

beforeEach(() => resetVideoUserData());

afterEach(async () => {
  await app?.end();
  app = undefined;
  mockParams = {};
  clearMmkv();
});

test("Watch shows each library as a shelf, with how many titles it holds and the titles", async () => {
  app = await renderSignedIn(<WatchScreen />);

  // Each shelf loads on its own.
  expect(
    await screen.findByRole("button", { name: /^Movies, 2,/ }),
  ).toBeTruthy();
  expect(cardTitles(/^Movies/).sort()).toEqual(["Flow Movie", "Flow Short"]);
  expect(
    await screen.findByRole("button", { name: /^Shows, 1,/ }),
  ).toBeTruthy();
  expect(cardTitles(/^Shows/)).toEqual(["Flow Show"]);
});

test("a shelf's heading opens the library's own page", async () => {
  app = await renderSignedIn(<WatchScreen />);

  await fireEvent.press(
    await screen.findByRole("button", { name: /^Shows, 1,/ }),
  );
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/(auth)/(tabs)/(libraries)/titles/[libraryId]",
    params: { libraryId: server.libraries.Shows },
  });
});

test("a library's page lists every title in it", async () => {
  mockParams = { libraryId: server.libraries.Movies };
  app = await renderSignedIn(<WatchLibraryScreen />);

  await waitFor(() =>
    expect(
      screen
        .getAllByRole("button")
        .map((card) => String(card.props.accessibilityLabel).split(", ")[0])
        .filter((title) => title.startsWith("Flow "))
        .sort(),
    ).toEqual(["Flow Movie", "Flow Short"]),
  );
});
