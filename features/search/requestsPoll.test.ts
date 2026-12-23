import {
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
  MediaType,
} from "@/features/seerr/types";
import { requestsPoll } from "./requestsPoll";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const film = (status: MediaStatus, updatedAt: string, downloads = 0) =>
  ({
    type: MediaType.MOVIE,
    status: MediaRequestStatus.APPROVED,
    is4k: false,
    updatedAt,
    media: { status, downloadStatus: Array(downloads).fill({ size: 1 }) },
  }) as unknown as MediaRequest;

const { PROCESSING, AVAILABLE } = MediaStatus;
const poll = (...requests: MediaRequest[]) => requestsPoll(requests, NOW);

test("asks often while something downloads", () => {
  expect(poll(film(PROCESSING, "2026-12-01T00:00:00Z", 1))).toBe(30_000);
});

test("asks now and then while one just approved may start", () => {
  expect(poll(film(PROCESSING, "2026-12-23T09:00:00Z"))).toBe(60_000);
});

test("leaves the rest to the next visit", () => {
  expect(poll()).toBe(false);
  // Approved long ago and not out yet.
  expect(poll(film(PROCESSING, "2026-12-01T00:00:00Z"))).toBe(false);
  // Here already: a better copy is on its way.
  expect(poll(film(AVAILABLE, "2026-12-23T09:00:00Z", 1))).toBe(false);
});
