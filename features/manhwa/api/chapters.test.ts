import { type Chapter, nextToRead } from "./chapters";

const chapter = (n: number, completed: boolean): Chapter => ({
  id: `BOOK${n}`,
  number: String(n),
  numberSort: n,
  pagesCount: 10,
  ...(completed ? { progress: { page: 1, completed } } : {}),
});

// As the server's resume: a re-read of an old chapter returns to the front.
test("after a chapter comes the next unread one, else the first unread, else the one after", () => {
  const next = (read: number[], after: number) =>
    nextToRead(
      [1, 2, 3, 4].map((n) => chapter(n, read.includes(n))),
      `BOOK${after}`,
    )?.id;
  expect(next([1, 2, 3], 1)).toBe("BOOK4");
  expect(next([2, 3, 4], 4)).toBe("BOOK1");
  expect(next([1, 2, 3, 4], 2)).toBe("BOOK3");
  expect(next([1, 2, 3, 4], 4)).toBeUndefined();
  expect(next([], 9)).toBeUndefined();
});
