import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { render, screen } from "@testing-library/react-native";
import { SortByOption, SortOrderOption } from "@/utils/atoms/filters";
import { TVCollectionView } from "./TVCollectionView";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/hooks/useTVItemActionModal", () => ({
  useTVItemActionModal: () => ({ showItemActions: () => {} }),
}));
jest.mock("@/hooks/useTVLibrarySheet", () => ({
  useTVLibrarySheet: () => ({ openSheet: () => {} }),
}));
jest.mock("@/components/common/TouchableItemRouter", () => ({
  getItemNavigation: () => "/",
}));
jest.mock("./library/filterValues", () => ({
  useTVFilterValues: () => ({}),
}));

const film = (index: number): BaseItemDto => ({
  Id: `film-${index}`,
  Name: `Film ${index}`,
  Type: "Movie",
});

const view = (total: number, isLoading = false) => (
  <TVCollectionView
    collectionId='c'
    title='The Trilogy'
    items={isLoading ? [] : [film(1), film(2), film(3)]}
    total={total}
    isLoading={isLoading}
    isFetching={isLoading}
    hasNextPage={false}
    fetchNextPage={() => {}}
    genres={{ picked: [], set: () => {} }}
    years={{ picked: [], set: () => {} }}
    tags={{ picked: [], set: () => {} }}
    sortOptions={[]}
    sortBy={SortByOption.PremiereDate}
    setSortBy={() => {}}
    sortOrder={SortOrderOption.Ascending}
    setSortOrder={() => {}}
  />
);

describe("TVCollectionView", () => {
  test("a handful of films is just its name and the films", async () => {
    await render(view(3));

    expect(screen.getByText("The Trilogy")).toBeTruthy();
    expect(screen.getByText("Film 3")).toBeTruthy();
    expect(screen.queryByText("library.sort")).toBeNull();
  });

  // The total is gone while a new order loads. The button that asked for it
  // must stay, or the remote is left standing on nothing.
  test("a large one keeps its buttons while a new order loads", async () => {
    const { rerender } = await render(view(80));
    expect(screen.getByText("library.sort")).toBeTruthy();

    await rerender(view(0, true));

    expect(screen.getByText("library.sort")).toBeTruthy();
  });
});
