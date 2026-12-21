import { knownPlaces, lastPlaceIn } from "./places";
import { progressQueue } from "./progressSync";

const scope = { serverKey: "https://media.example.com", userId: "user-1" };
const at = Date.parse("2026-12-03T10:00:00.000Z");

test("a chapter's place is its queued read, else the one kept after sending", () => {
  expect(lastPlaceIn(scope, "BOOK1")).toBeUndefined();
  knownPlaces.remember({
    ...scope,
    seriesId: "SERIES1",
    bookId: "BOOK1",
    page: 5,
    pages: 10,
    at,
  });
  expect(lastPlaceIn(scope, "BOOK1")).toEqual({
    position: 5,
    modified: "2026-12-03T10:00:00.000Z",
  });
  expect(lastPlaceIn({ ...scope, userId: "user-2" }, "BOOK1")).toBeUndefined();

  progressQueue.enqueue({
    ...scope,
    bookId: "BOOK1",
    seriesId: "SERIES1",
    position: 7,
    pagesCount: 10,
    modified: "2026-12-03T11:00:00.000Z",
  });
  expect(lastPlaceIn(scope, "BOOK1")?.position).toBe(7);
});
