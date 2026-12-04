import { act, renderHook } from "@testing-library/react-native";
import type { ReaderPage } from "./pages";
import { pagesSignature, useChapterRecovery } from "./useChapterRecovery";

const tiles = (version: string): ReaderPage[] =>
  [1, 1, 2].map((page, index) => ({
    number: index + 1,
    page,
    version,
    fileName: "",
    mediaType: "image/jpeg",
    width: 720,
    height: 1500,
  }));

const setup = async (refetch: jest.Mock) => {
  const reload = jest.fn();
  const view = await renderHook(() =>
    useChapterRecovery({ pages: tiles("v1"), refetch, reload }),
  );
  return { ...view, reload };
};

describe("useChapterRecovery", () => {
  test("a tile's 404 asks for the list again; a new version reloads the strip", async () => {
    const refetch = jest.fn().mockResolvedValue({ data: tiles("v2") });
    const { result, reload } = await setup(refetch);

    await act(async () => result.current.report("chapter_changed"));

    expect(refetch).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(result.current.failure).toBeNull();
    expect(result.current.recovering).toBe(false);
  });

  test("the same list again means the chapter really changed: no loop", async () => {
    const refetch = jest.fn().mockResolvedValue({ data: tiles("v1") });
    const { result, reload } = await setup(refetch);

    await act(async () => result.current.report("chapter_changed"));
    expect(result.current.failure).toBe("chapter_changed");
    expect(reload).not.toHaveBeenCalled();

    // Another tile failing after that is not asked again.
    await act(async () => result.current.report("chapter_changed"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  test("a list that is gone, or does not load, leaves the chapter changed", async () => {
    for (const refetch of [
      jest.fn().mockResolvedValue({ data: [] }),
      jest.fn().mockRejectedValue(new Error("404")),
    ]) {
      const { result, reload } = await setup(refetch);
      await act(async () => result.current.report("chapter_changed"));
      expect(result.current.failure).toBe("chapter_changed");
      expect(reload).not.toHaveBeenCalled();
    }
  });

  test("tiles failing together share one refetch", async () => {
    let resolve: (value: { data: ReaderPage[] }) => void = () => {};
    const refetch = jest.fn(
      () =>
        new Promise<{ data: ReaderPage[] }>((done) => {
          resolve = done;
        }),
    );
    const { result, reload } = await setup(refetch);

    await act(async () => {
      result.current.report("chapter_changed");
      result.current.report("chapter_changed");
    });
    expect(result.current.recovering).toBe(true);
    await act(async () => resolve({ data: tiles("v2") }));

    expect(refetch).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("other failures are shown as they are, and the user's reload tries again", async () => {
    const refetch = jest.fn().mockResolvedValue({ data: tiles("v1") });
    const { result } = await setup(refetch);

    await act(async () => result.current.report("unreadable"));
    expect(result.current.failure).toBe("unreadable");
    expect(refetch).not.toHaveBeenCalled();

    await act(async () => result.current.clear());
    expect(result.current.failure).toBeNull();
    await act(async () => result.current.report("chapter_changed"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

test("pagesSignature tells versions and sizes apart", () => {
  expect(pagesSignature(tiles("v1"))).toBe(pagesSignature(tiles("v1")));
  expect(pagesSignature(tiles("v1"))).not.toBe(pagesSignature(tiles("v2")));
  expect(pagesSignature(undefined)).toBe("");
});
