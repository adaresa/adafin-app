/**
 * Flow: reading manhwa, against the flow test server (`bun run e2e:flows:up`,
 * then `bun run test:flows`), once over each manhwa API: api 1 (the bridge
 * and its reading service) and api 2 (the Adafin plugin over Jellyfin's
 * Books library, whose tall pages come as several tiles). The Read tab, the
 * series page and the reader run whole over the manhwa session the
 * signed-in shell opens; images come into a stand-in for expo-image's disk
 * cache (`test-utils/flows/images.ts`), and reads are checked on the server.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { type ReactElement, useState } from "react";
import { Platform } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { SeriesDetailScreen } from "@/features/manhwa/library/SeriesDetailScreen";
import { ReadScreen } from "@/features/manhwa/read/ReadScreen";
import { ReaderScreen } from "@/features/manhwa/reader/ReaderScreen";
import {
  chooseAction,
  showActionSheetWithOptions,
} from "@/test-utils/actionSheet";
import { router } from "@/test-utils/expoRouter";
import { renderWithSession } from "@/test-utils/flows/app";
import { disk } from "@/test-utils/flows/fileSystem";
import { imageCache } from "@/test-utils/flows/images";
import { flowManhwaApis } from "@/test-utils/flows/manhwa";
import { network } from "@/test-utils/flows/network";
import { route } from "@/test-utils/flows/route";
import { onServer } from "@/test-utils/flows/server";
import { startSignedIn } from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";
import { emitAppState, stubReactNative } from "@/test-utils/reactNative";

jest.mock(
  "expo-router",
  () => jest.requireActual("@/test-utils/flows/route").expoRouterModule,
);
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
// Video downloads are their own flow; here nothing is downloaded.
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);

/** The series page, which a test can leave and open again in one app. */
let setVisible: (visible: boolean) => void = () => {};
const SeriesPage = () => {
  const [visible, set] = useState(true);
  setVisible = set;
  return visible ? <SeriesDetailScreen /> : null;
};

describe.each(flowManhwaApis().map((api) => [api.name, api] as const))(
  "over %s",
  (_name, api) => {
    const { seriesId, books } = api.manhwa;
    const [firstChapter] = books;
    const { readProgress, resetReading, setChapterRead } = api;

    let session: Awaited<ReturnType<typeof startSignedIn>> | undefined;
    const views: { unmount: () => Promise<void> }[] = [];

    /** A screen of the app, signed in; it stays mounted until it is closed. */
    const show = async (page: ReactElement) => {
      session ??= await startSignedIn(undefined, { url: api.url });
      const rendered = await renderWithSession(page);
      views.push(rendered.view);
      return rendered;
    };

    const close = async () => {
      await views.pop()?.unmount();
    };

    /** Where the last press went, with its params opened as the route. */
    const follow = () => {
      const [href] = router.push.mock.calls.at(-1) ?? [];
      router.push.mockClear();
      const { pathname, params } = href as {
        pathname: string;
        params: Record<string, string>;
      };
      route.open(params);
      return { pathname, params };
    };

    /** The reader on `bookId`, once its pages are on screen. */
    const openReader = async (bookId: string) => {
      route.open({ bookId, seriesId });
      await show(<ReaderScreen />);
      await waitFor(() =>
        expect(
          screen.getAllByLabelText("adafin.reader.page_label"),
        ).toHaveLength(api.images(firstChapter)),
      );
    };

    /** The page the reader is on, as its slider tells a screen reader. */
    const readerPage = () =>
      screen.getByLabelText("adafin.reader.page_slider").props
        .accessibilityValue.now as number;

    /** A page on with the slider, as a screen reader's swipe up does. */
    const nextPage = async () => {
      await fireEvent(
        screen.getByLabelText("adafin.reader.page_slider"),
        "accessibilityAction",
        { nativeEvent: { actionName: "increment" } },
      );
    };

    beforeEach(() => resetReading());
    // Leaves the server as it was found, for the next suite and a device run.
    afterAll(() => resetReading());

    afterEach(async () => {
      while (views.length > 0) await close();
      await session?.end();
      session = undefined;
      imageCache.clear();
      route.reset();
      clearMmkv();
    });

    test("the Read tab lists the server's series, whose page opens its first chapter", async () => {
      await show(<ReadScreen />);
      const [card] = await screen.findAllByRole("button", {
        name: /^Flow Manhwa, adafin\.media\.kind_manhwa/,
      });
      await fireEvent.press(card);
      expect(follow()).toEqual({
        pathname: "/(auth)/(tabs)/(manhwa)/manhwa/series/[seriesId]",
        params: { seriesId },
      });
      await close();

      await show(<SeriesDetailScreen />);
      // Every chapter the server holds is listed.
      await waitFor(() =>
        expect(
          screen.getAllByRole("button", {
            name: /^adafin\.media\.chapter(, |$)/,
          }),
        ).toHaveLength(books.length),
      );
      await fireEvent.press(
        screen.getByRole("button", { name: "adafin.manhwa.start_reading" }),
      );
      expect(follow()).toEqual({
        pathname: "/(auth)/manhwa-reader/[bookId]",
        params: { seriesId, bookId: firstChapter.id },
      });
    });

    test("a chapter opens on its images, each fetched with the reading session's credentials", async () => {
      await openReader(firstChapter.id);

      expect(readerPage()).toBe(1);
      await waitFor(() => {
        const images = imageCache
          .fetched()
          .filter(
            (image) => api.imageOf(firstChapter.id, image.url) !== undefined,
          );
        expect(
          images.map((image) => api.imageOf(firstChapter.id, image.url)).sort(),
        ).toEqual(api.imageNames(firstChapter).sort());
        for (const image of images) {
          expect(image.status).toBe(200);
          expect(image.contentType).toBe("image/jpeg");
          expect(api.signedIn(image.headers)).toBe(true);
        }
      });
    });

    test("reading on and leaving records the page on the server", async () => {
      await openReader(firstChapter.id);

      await nextPage();
      await nextPage();
      expect(readerPage()).toBe(3);
      await fireEvent.press(
        screen.getByRole("button", { name: "adafin.reader.back" }),
      );

      await onServer(async () =>
        expect((await readProgress(firstChapter.id))?.page).toBe(3),
      );
    });

    test("a chapter left part-way on another device opens where it was left", async () => {
      await setChapterRead(firstChapter.id, 3);

      await openReader(firstChapter.id);

      await waitFor(() => expect(readerPage()).toBe(3));
    });

    test("a read on another device shows on the series page once the app comes back", async () => {
      // Routes the app's foreground listeners through emitAppState.
      stubReactNative({ OS: Platform.OS as "ios" | "android" });
      // One query cache across both visits to the series page, as in the app.
      route.open({ seriesId });
      const { client } = await show(<SeriesPage />);
      /** The page the series page's chapter list holds for chapter 1. */
      const listedPage = () =>
        client
          .getQueryCache()
          .findAll({ predicate: ({ queryKey }) => queryKey[3] === "chapters" })
          .flatMap(({ state }) => (state.data as Chapter[] | undefined) ?? [])
          .find((chapter) => chapter.id === firstChapter.id)?.progress?.page;
      await waitFor(() =>
        expect(
          screen.getAllByRole("button", {
            name: /^adafin\.media\.chapter(, |$)/,
          }),
        ).toHaveLength(books.length),
      );
      expect(listedPage()).toBeUndefined();
      await act(async () => setVisible(false));

      // Read part-way elsewhere while the app was in the background.
      await setChapterRead(firstChapter.id, 3);
      await act(async () => emitAppState("active"));
      await act(async () => setVisible(true));

      // The chapter list, fresh for minutes otherwise, is asked again, so the
      // chapter opens where the other device left it.
      await waitFor(() => expect(listedPage()).toBe(3));
    });

    type Rendered = {
      props: Record<string, unknown>;
      children?: (Rendered | string)[] | null;
    };

    /** The image each page draws, by where it comes from, in page order. */
    const pageSources = () => {
      const sources: (string | undefined)[] = [];
      const firstSource = (node: Rendered): string | undefined => {
        const source = node.props.source as { uri?: string } | undefined;
        if (source?.uri) return source.uri;
        for (const child of node.children ?? []) {
          if (typeof child === "string") continue;
          const found = firstSource(child);
          if (found) return found;
        }
        return undefined;
      };
      const visit = (node: Rendered | string) => {
        if (typeof node === "string") return;
        if (node.props.accessibilityLabel === "adafin.reader.page_label") {
          sources.push(firstSource(node));
          return;
        }
        for (const child of node.children ?? []) visit(child);
      };
      const tree = screen.toJSON() as Rendered | Rendered[] | null;
      for (const node of Array.isArray(tree) ? tree : tree ? [tree] : []) {
        visit(node);
      }
      return sources;
    };

    test("a downloaded chapter reads offline from the phone, and the read reaches the server once back online", async () => {
      await openReader(firstChapter.id);
      // The bottom bar's control; the chapters sheet's rows, drawn in place by
      // the sheet's double, follow it with their own.
      const [download] = screen.getAllByRole("button", {
        name: "adafin.design.download",
      });
      await fireEvent.press(download);
      // The native action sheet: Download this chapter.
      const [{ options }] = showActionSheetWithOptions.mock.calls.at(-1);
      expect(options[0]).toBe("adafin.downloads.download_this_chapter");
      await act(async () => chooseAction(0));
      await waitFor(() =>
        expect(disk.files()).toContainEqual(
          expect.stringMatching(
            new RegExp(`/${firstChapter.id}/manifest.json$`),
          ),
        ),
      );
      await close();
      await network.goOffline();

      await openReader(firstChapter.id);

      // Every page is drawn from a file on the phone, and none was asked of the
      // server while offline.
      await waitFor(() => {
        const sources = pageSources();
        expect(sources).toHaveLength(api.images(firstChapter));
        for (const uri of sources) {
          expect(uri).toMatch(/^file:\/\//);
          expect(disk.read(uri as string)?.byteLength).toBeGreaterThan(0);
        }
      });
      expect(
        imageCache
          .fetched()
          .filter(
            (image) =>
              image.offline &&
              api.imageOf(firstChapter.id, image.url) !== undefined,
          ),
      ).toEqual([]);

      await nextPage();
      await nextPage();
      await fireEvent.press(
        screen.getByRole("button", { name: "adafin.reader.back" }),
      );
      // Back on the series page, offline: the read waits on the phone.
      await close();
      await show(<SeriesDetailScreen />);
      expect(await readProgress(firstChapter.id)).toBeUndefined();

      await network.goOnline();
      await onServer(async () =>
        expect((await readProgress(firstChapter.id))?.page).toBe(3),
      );
    });
  },
);
