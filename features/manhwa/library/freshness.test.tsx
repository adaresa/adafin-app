import {
  IsRestoringProvider,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, type AppStateStatus } from "react-native";
import {
  MANHWA_LIBRARY_REFRESH_MS,
  MANHWA_LIBRARY_STALE_MS,
} from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import {
  chaptersBehindLibrary,
  libraryFreshness,
  useStaleManhwaListsOnReturn,
} from "./freshness";

const chapter = (n: number): Chapter => ({
  id: `book-${n}`,
  number: String(n),
  numberSort: n,
  pagesCount: 4,
});

describe("libraryFreshness", () => {
  test("Read polls once a minute while in front, and a minute-old library is stale there", () => {
    expect(libraryFreshness({ poll: true, focused: true })).toEqual({
      staleTime: MANHWA_LIBRARY_REFRESH_MS,
      refetchInterval: MANHWA_LIBRARY_REFRESH_MS,
    });
    expect(libraryFreshness({ poll: true, focused: false })).toEqual({
      staleTime: MANHWA_LIBRARY_REFRESH_MS,
      refetchInterval: false,
    });
  });

  test("every other screen never polls and uses the cached library for minutes", () => {
    for (const focused of [true, false]) {
      expect(libraryFreshness({ poll: false, focused })).toEqual({
        staleTime: MANHWA_LIBRARY_STALE_MS,
        refetchInterval: false,
      });
    }
    expect(MANHWA_LIBRARY_STALE_MS).toBeGreaterThanOrEqual(60_000);
  });
});

describe("chaptersBehindLibrary", () => {
  const chapters = [chapter(1), chapter(2)];

  test("a library asked since that counts more chapters puts the list behind", () => {
    expect(
      chaptersBehindLibrary({
        chapters,
        chaptersAt: 1_000,
        libraryCount: 3,
        libraryAt: 2_000,
      }),
    ).toBe(true);
  });

  test("a list asked after the library is not behind, whatever it counts, so it is asked once", () => {
    expect(
      chaptersBehindLibrary({
        chapters,
        chaptersAt: 3_000,
        libraryCount: 3,
        libraryAt: 2_000,
      }),
    ).toBe(false);
  });

  test("the same count, fewer, no list or no library entry leave it alone", () => {
    const base = { chapters, chaptersAt: 1_000, libraryAt: 2_000 };
    expect(chaptersBehindLibrary({ ...base, libraryCount: 2 })).toBe(false);
    expect(chaptersBehindLibrary({ ...base, libraryCount: 1 })).toBe(false);
    expect(chaptersBehindLibrary({ ...base, libraryCount: undefined })).toBe(
      false,
    );
    expect(
      chaptersBehindLibrary({ ...base, chapters: undefined, libraryCount: 3 }),
    ).toBe(false);
  });
});

describe("useStaleManhwaListsOnReturn", () => {
  const LIBRARY = manhwaQueryKeys.library("server", "user");

  const setup = () => {
    const queryClient = new QueryClient();
    let onChange: (state: AppStateStatus) => void = () => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, run) => {
      onChange = run as typeof onChange;
      return { remove: () => {} } as ReturnType<
        typeof AppState.addEventListener
      >;
    });
    const fresh = () => {
      queryClient.setQueryData(LIBRARY, []);
      return () => queryClient.getQueryState(LIBRARY)?.isInvalidated;
    };
    const render = (restoring: { value: boolean }) =>
      renderHook(() => useStaleManhwaListsOnReturn(queryClient), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            <IsRestoringProvider value={restoring.value}>
              {children}
            </IsRestoringProvider>
          </QueryClientProvider>
        ),
      });
    return { queryClient, fresh, render, foreground: () => onChange("active") };
  };

  afterEach(() => jest.restoreAllMocks());

  test("a launch marks the lists stale once the persisted cache is restored, not before", async () => {
    const { queryClient, fresh, render } = setup();
    const restoring = { value: true };
    const stale = fresh();
    const { rerender } = await render(restoring);
    expect(stale()).toBe(false);

    restoring.value = false;
    await rerender({});

    expect(stale()).toBe(true);
    queryClient.clear();
  });

  test("each return to the foreground marks them stale again", async () => {
    const { queryClient, fresh, render, foreground } = setup();
    await render({ value: false });
    const stale = fresh();
    expect(stale()).toBe(false);

    await act(async () => foreground());

    expect(stale()).toBe(true);
    queryClient.clear();
  });
});
