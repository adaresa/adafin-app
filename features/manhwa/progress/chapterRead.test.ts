import type { Chapter } from "@/features/manhwa/api/chapters";
import { isRead, withQueuedRead } from "./chapterRead";

let mockQueued:
  | { position: number; pagesCount: number; modified: string }
  | undefined;
jest.mock("./progressSync", () => ({ queuedProgress: () => mockQueued }));

const modified = "2026-12-03T10:00:00.000Z";
const chapter = (completed?: boolean): Chapter => ({
  id: "BOOK1",
  number: "1",
  numberSort: 1,
  pagesCount: 10,
  ...(completed === undefined ? {} : { progress: { page: 1, completed } }),
});

afterEach(() => {
  mockQueued = undefined;
});

test("a read waiting for the server counts", () => {
  expect(isRead(chapter())).toBe(false);
  mockQueued = { position: 10, pagesCount: 10, modified };
  expect(isRead(chapter())).toBe(true);
  mockQueued = { position: 4, pagesCount: 10, modified };
  expect(isRead(chapter())).toBe(false);
  expect(withQueuedRead(chapter()).progress).toEqual({
    page: 4,
    completed: false,
    readDate: modified,
  });
});

test("reading a finished chapter again keeps it read", () => {
  mockQueued = { position: 4, pagesCount: 10, modified };
  expect(isRead(chapter(true))).toBe(true);
});
