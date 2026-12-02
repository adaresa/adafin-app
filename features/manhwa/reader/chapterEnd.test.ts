import type { Chapter } from "@/features/manhwa/api/chapters";
import { chapterEnd } from "./chapterEnd";

const chapter = (number: number): Chapter => ({
  id: `B${number}`,
  number: String(number),
  numberSort: number,
  pagesCount: 40,
});

const none = () => false;

describe("chapterEnd", () => {
  test("offers the next chapter from the server's list", () => {
    expect(
      chapterEnd({
        chapter: chapter(52),
        next: chapter(53),
        source: "server",
        isDownloaded: none,
      }),
    ).toEqual({ kind: "next", chapter: chapter(53), downloaded: false });
  });

  test("says when the next chapter is on the device", () => {
    expect(
      chapterEnd({
        chapter: chapter(52),
        next: chapter(53),
        source: "server",
        isDownloaded: (id) => id === "B53",
      }),
    ).toMatchObject({ kind: "next", downloaded: true });
  });

  test("offline, the next chapter is a downloaded one", () => {
    expect(
      chapterEnd({
        chapter: chapter(52),
        next: chapter(55),
        source: "downloads",
        isDownloaded: none,
      }),
    ).toEqual({ kind: "next", chapter: chapter(55), downloaded: true });
  });

  test("the server's last chapter is caught up", () => {
    expect(
      chapterEnd({
        chapter: chapter(53),
        next: undefined,
        source: "server",
        isDownloaded: none,
      }),
    ).toEqual({ kind: "caught_up" });
  });

  test("offline, the last downloaded chapter is not called caught up", () => {
    expect(
      chapterEnd({
        chapter: chapter(53),
        next: undefined,
        source: "downloads",
        isDownloaded: none,
      }),
    ).toEqual({ kind: "end_of_downloads" });
  });

  test("a chapter missing from the list offers only the way back", () => {
    expect(
      chapterEnd({
        chapter: undefined,
        next: undefined,
        source: "server",
        isDownloaded: none,
      }),
    ).toEqual({ kind: "unknown" });
  });
});
