import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { SeerrTitle } from "./model";
import { TVSearchPage, type TVSearchPageProps } from "./TVSearchPage";

jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom({ basePath: "http://server" }) };
});
// The real module drags the whole settings UI in; the TV sizes only read this.
// A poster is its name and its two presses here; its artwork, its glass and
// its focus animation need the native side.
jest.mock("@/components/tv/TVPosterCard", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    TVPosterCard: ({ item, onPress, onLongPress }: any) => (
      <Pressable
        onPress={() => onPress(item)}
        onLongPress={onLongPress && (() => onLongPress(item))}
      >
        <Text>{item.Name}</Text>
      </Pressable>
    ),
  };
});
// The native search field and the Discover rows are not what is under test.
jest.mock("@/modules/tv-search", () => ({ TvSearchView: () => null }));
jest.mock("@/features/seerr/discover/TVDiscover", () => {
  const { Text } = jest.requireActual("react-native");
  return { TVDiscover: () => <Text>browse</Text> };
});
jest.mock("./TVSeerrSearchResults", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    TVSeerrSearchResults: ({ titles, persons }: any) =>
      [...titles, ...persons].map((found: any) => (
        <Text key={found.id}>{found.title ?? found.name}</Text>
      )),
  };
});
jest.mock("./TVSearchField", () => ({ TVSearchField: () => null }));

const studio: BaseItemDto = { Id: "studio-1", Type: "Studio", Name: "Pixar" };
const actor: BaseItemDto = { Id: "person-1", Type: "Person", Name: "Tom" };

const textOf = ({ children }: { children: unknown[] }) => children.join("");

const renderPage = async (
  results: Partial<TVSearchPageProps>,
  onItemPress = jest.fn(),
  onItemLongPress = jest.fn(),
) => {
  await render(
    <TVSearchPage
      search='pix'
      setSearch={() => {}}
      debouncedSearch='pix'
      {...results}
      loading={false}
      noResults={false}
      onItemPress={onItemPress}
      onItemLongPress={onItemLongPress}
      canRequest={false}
    />,
  );
  return { onItemPress, onItemLongPress };
};

describe("TV search studios", () => {
  test("lists the studios in a section of their own and opens one", async () => {
    const { onItemPress } = await renderPage({ studios: [studio] });

    expect(screen.getByText("search.studios")).toBeTruthy();
    await fireEvent.press(screen.getByText("Pixar"));
    expect(onItemPress).toHaveBeenCalledWith(studio);
  });

  test("shows no studios section when the search found none", async () => {
    await renderPage({ studios: [], actors: [actor] });

    expect(screen.queryByText("search.studios")).toBeNull();
    expect(screen.getByText("search.actors")).toBeTruthy();
  });

  // The long press marks an item played, which means nothing for these.
  test("offers the long press on a film but not on a studio or a person", async () => {
    const film: BaseItemDto = { Id: "m", Type: "Movie", Name: "Up" };
    const { onItemPress, onItemLongPress } = await renderPage({
      movies: [film],
      studios: [studio],
      actors: [actor],
    });

    await fireEvent(screen.getByText("Pixar"), "longPress");
    await fireEvent(screen.getByLabelText("Tom"), "longPress");
    expect(onItemLongPress).not.toHaveBeenCalled();
    await fireEvent(screen.getByText("Up"), "longPress");
    expect(onItemLongPress).toHaveBeenCalledWith(film);

    await fireEvent.press(screen.getByLabelText("Tom"));
    expect(onItemPress).toHaveBeenCalledWith(actor);
  });
});

describe("what can be requested", () => {
  const page = (props: Partial<TVSearchPageProps>) => (
    <TVSearchPage
      search='dune'
      setSearch={() => {}}
      debouncedSearch='dune'
      loading={false}
      noResults
      onItemPress={() => {}}
      canRequest
      {...props}
    />
  );
  const dune = { id: 1, mediaType: "movie", title: "Dune" } as SeerrTitle;
  const zendaya = { id: 2, mediaType: "person", name: "Zendaya" };
  const empty = "adafin.search.no_results";

  test("shows it where the library has no match, instead of the empty message", async () => {
    const { rerender } = await render(page({ requestable: [dune] }));
    expect(screen.getByText("Dune")).toBeTruthy();
    expect(screen.queryByText(empty)).toBeNull();

    // Not before both have answered.
    await rerender(page({ seerrLoading: true }));
    expect(screen.queryByText(empty)).toBeNull();
    await rerender(page({}));
    expect(screen.getByText(empty)).toBeTruthy();
  });

  test("comes after the library's titles and before its people", async () => {
    await render(
      page({
        noResults: false,
        movies: [{ Id: "m", Type: "Movie", Name: "Dune Drifter" }],
        actors: [actor],
        requestable: [dune],
        seerrPersons: [zendaya] as TVSearchPageProps["seerrPersons"],
      }),
    );
    expect(screen.getAllByText(/^(Dune.*|Tom|Zendaya)$/).map(textOf)).toEqual([
      "Dune Drifter",
      "Dune",
      "Tom",
    ]);
  });

  test("before a search there is something to browse", async () => {
    const { rerender } = await render(
      page({
        debouncedSearch: "",
        discoverSliders: [{}] as TVSearchPageProps["discoverSliders"],
      }),
    );
    expect(screen.getByText("browse")).toBeTruthy();
    expect(screen.getByText("adafin.search.browse_note_tv")).toBeTruthy();
    expect(screen.queryByText("adafin.search.start_title")).toBeNull();

    // Nothing to request here: the library's own.
    await rerender(
      page({
        debouncedSearch: "",
        canRequest: false,
        movies: [{ Id: "m", Type: "Movie", Name: "Up" }],
      }),
    );
    expect(screen.getByText("Up")).toBeTruthy();
    expect(screen.queryByText("adafin.search.browse_note_tv")).toBeNull();

    await rerender(page({ debouncedSearch: "", canRequest: false }));
    expect(screen.getByText("adafin.search.start_title")).toBeTruthy();
  });

  test("the sort stands beside the field", async () => {
    const onPress = jest.fn();
    await render(page({ sort: { label: "A to Z", onPress } }));
    await fireEvent.press(
      screen.getByLabelText("library.filters.sort_by: A to Z"),
    );
    expect(onPress).toHaveBeenCalled();
  });
});
