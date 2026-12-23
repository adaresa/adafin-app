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
