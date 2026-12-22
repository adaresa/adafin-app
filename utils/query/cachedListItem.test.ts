import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { QueryClient } from "@tanstack/react-query";
import { cachedListItem } from "./cachedListItem";

const movie = (over: BaseItemDto = {}): BaseItemDto => ({
  Id: "movie-1",
  Type: "Movie",
  Name: "A Film",
  ImageTags: { Primary: "tag" },
  ...over,
});

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
});
afterEach(() => client.clear());

describe("cachedListItem", () => {
  test.each([
    ["a list", [movie()]],
    ["a shelf", { items: [movie()], total: 1 }],
    ["a server answer", { Items: [movie()] }],
    ["an infinite grid", { pages: [{ items: [] }, { items: [movie()] }] }],
  ])("finds the item in %s", (_name, data) => {
    client.setQueryData(["some", "list"], data);

    expect(cachedListItem(client, "movie-1")?.Name).toBe("A Film");
  });

  test("takes the newest answer, for its watched state", () => {
    client.setQueryData(["new"], [movie({ UserData: { Key: "new" } })], {
      updatedAt: 2_000,
    });
    client.setQueryData(["old"], [movie({ UserData: { Key: "old" } })], {
      updatedAt: 1_000,
    });

    expect(cachedListItem(client, "movie-1")?.UserData?.Key).toBe("new");
  });

  // Home's recently played list asks for no images: the page would draw blank.
  test("passes over an item without images", () => {
    client.setQueryData(["bare"], [movie({ ImageTags: {} })]);

    expect(cachedListItem(client, "movie-1")).toBeUndefined();
  });

  test("leaves other kinds of item to their own pages", () => {
    client.setQueryData(["list"], [movie({ Type: "BoxSet" })]);

    expect(cachedListItem(client, "movie-1")).toBeUndefined();
  });

  // Home's cards for a show are built from its episodes.
  test("heads a show's page from one of its episodes", () => {
    client.setQueryData(
      ["home"],
      [
        {
          Id: "episode-1",
          Type: "Episode",
          SeriesId: "series-1",
          SeriesName: "A Show",
          SeriesPrimaryImageTag: "poster",
          ParentBackdropItemId: "series-1",
          ParentBackdropImageTags: ["backdrop"],
        },
      ],
    );

    expect(cachedListItem(client, "series-1")).toMatchObject({
      Id: "series-1",
      Type: "Series",
      Name: "A Show",
      ImageTags: { Primary: "poster" },
      BackdropImageTags: ["backdrop"],
    });
  });

  test("reads nothing out of answers that are no lists", () => {
    client.setQueryData(["text"], "<html>");
    client.setQueryData(["null"], null);
    client.setQueryData(["holes"], [null, "movie-1", 3]);

    expect(cachedListItem(client, "movie-1")).toBeUndefined();
  });
});
