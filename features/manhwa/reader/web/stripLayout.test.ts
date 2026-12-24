import type { ReaderPage } from "../pages";
import {
  BAR,
  keepPlace,
  READER_WIDTH_DEFAULT,
  readWidth,
  stepWidth,
  stripLayout,
} from "./stripLayout";

const pages = [1, 2, 3].map(
  (number) => ({ number, width: 800, height: 1600 }) as ReaderPage,
);

test("pages follow each other below the bar", () => {
  const layout = stripLayout(pages, 800, {});
  expect(layout.tops).toEqual([BAR, BAR + 1600, BAR + 3200]);
  expect(layout.height).toBe(BAR + 4800);
});

test("another width keeps the picture in the middle of the window there", () => {
  const before = stripLayout(pages, 800, {});
  const after = stripLayout(pages, 400, {});
  // The middle of the second page is in the middle of the window.
  const top = before.tops[1] + 800 - 450;
  expect(keepPlace(before, after, top, 900)).toBe(after.tops[1] + 400 - 450);
});

test("the end card stays where it is when the pages change size", () => {
  const before = stripLayout(pages, 800, {});
  const after = stripLayout(pages, 400, {});
  const top = keepPlace(before, after, before.height - 100, 900);
  expect(top).toBe(after.height - 100);
});

test("the start stays the start", () => {
  const before = stripLayout(pages, 800, {});
  expect(keepPlace(before, stripLayout(pages, 400, {}), 0, 900)).toBe(0);
});

describe("the page's width", () => {
  test("steps up and down, and stops at the ends", () => {
    expect(stepWidth(800, 1, 2000)).toBe(960);
    expect(stepWidth(800, -1, 2000)).toBe(680);
    expect(stepWidth(1200, 1, 2000)).toBe(1200);
    expect(stepWidth(560, -1, 2000)).toBe(560);
  });

  test("steps from what is seen when the window is narrower", () => {
    expect(stepWidth(1200, -1, 900)).toBe(800);
    expect(stepWidth(1200, 1, 900)).toBe(1200);
  });

  test("falls back when the saved width is no longer offered", () => {
    expect(readWidth(undefined)).toBe(READER_WIDTH_DEFAULT);
    expect(readWidth(123)).toBe(READER_WIDTH_DEFAULT);
    expect(readWidth(960)).toBe(960);
  });
});
