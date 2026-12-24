import { MediaStatus } from "@/features/seerr/types";
import type { SeerrTitle } from "./model";
import { seerrShelfCards } from "./resultRows";

test("says what tells titles apart: the year, the kind, or both", () => {
  const title = {
    id: 1,
    mediaType: "movie",
    title: "Severance",
    releaseDate: "2006-08-25",
    voteAverage: 6.3,
  } as SeerrTitle;
  const t = ((key: string) => key) as never;
  const line = (mixed?: boolean, dated?: boolean) =>
    seerrShelfCards([title], t, undefined, mixed, dated).cards[0].subtitle;
  expect(line()).toBe("2006 · ★ 6.3");
  expect(line(true)).toBe("adafin.media.kind_movie · ★ 6.3");
  expect(line(true, true)).toBe("2006 · adafin.media.kind_movie · ★ 6.3");
});

test("a card keeps where its request stands apart from what the title is", () => {
  const title = {
    id: 1,
    mediaType: "tv",
    name: "Severance",
    firstAirDate: "2022-02-18",
    voteAverage: 8.4,
    mediaInfo: { status: MediaStatus.PROCESSING },
  } as SeerrTitle;
  const t = ((key: string) => key) as never;
  const card = (mixed: boolean) =>
    seerrShelfCards([title], t, undefined, mixed).cards[0];
  const label = "adafin.search.status.approved";
  expect(card(false).subtitle).toBe(label);
  expect(card(false).request).toEqual({
    state: "approved",
    label,
    detail: "2022 · ★ 8.4",
  });
  expect(card(true).request?.detail).toBe("adafin.media.kind_show · 2022");
});
