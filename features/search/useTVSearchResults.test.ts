import { photographedPersons } from "./useTVSearchResults";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);

test("someone without a photo is found only by their full name", () => {
  const person = (name: string, profilePath?: string) => ({
    mediaType: "person",
    name,
    profilePath,
  });
  const found = [
    person("Joan Severance", "/joan.jpg"),
    person("Al Severance"),
    { mediaType: "movie", title: "Severance" },
  ];
  const names = (query: string) =>
    photographedPersons(found, query).map(({ name }) => name);
  expect(names("severance")).toEqual(["Joan Severance"]);
  expect(names("al severance")).toEqual(["Joan Severance", "Al Severance"]);
});
