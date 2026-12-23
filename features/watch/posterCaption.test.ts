import { posterCaption } from "./posterCaption";

test("the year in a library of films or shows, the kind in a mixed one", () => {
  const film = { Type: "Movie", ProductionYear: 2019 } as const;
  expect(posterCaption(film, "movies")).toBe("2019");
  expect(
    posterCaption(
      { Type: "Series", ProductionYear: 2019, Status: "Continuing" },
      "tvshows",
    ),
  ).toBe("2019–");
  expect(posterCaption(film, undefined)).toBeUndefined();
  expect(posterCaption({ Type: "Movie" }, "movies")).toBeUndefined();
});
