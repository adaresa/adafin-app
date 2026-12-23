import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { apiAtom } from "@/providers/JellyfinProvider";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { TVActorPage } from "./TVActorPage";

jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
jest.mock("expo-router", () => ({ useSegments: () => [] }));
jest.mock("@/hooks/useAppRouter", () => () => ({ push: () => {} }));
jest.mock(
  "@/hooks/useTVItemActionModal",
  () =>
    jest.requireActual("@/test-utils/tvItemActionModal")
      .tvItemActionModalModule,
);
// Navigation is not under test; the real module pulls in the downloads.
jest.mock("@/components/common/TouchableItemRouter", () => ({
  getItemNavigation: () => "/items/page",
}));
jest.mock("@/utils/jellyfin/user-library/getUserItemData", () => ({
  getUserItemData: async () => ({
    Id: "person-1",
    Name: "Jane Doe",
    Type: "Person",
    Overview: "An actor.",
  }),
}));
// A card stands in as what the remote focuses.
jest.mock("@/components/tv/TVPosterCard", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    TVPosterCard: ({
      item,
      onFocus,
      hasTVPreferredFocus,
    }: {
      item: BaseItemDto;
      onFocus: () => void;
      hasTVPreferredFocus: boolean;
    }) => (
      <Pressable
        testID={hasTVPreferredFocus ? "first" : `poster ${item.Id}`}
        onFocus={onFocus}
      />
    ),
  };
});

const api = getDefaultStore().get(apiAtom) as ReturnType<typeof makeApi>;

const answer = (movies: BaseItemDto[], series: BaseItemDto[]) => {
  api.mock.reset();
  // The SDK writes the query into the URL.
  api.mock.onGet(/\/Items\?/).reply((config) => [
    200,
    {
      Items:
        new URL(config.url ?? "").searchParams.get("includeItemTypes") ===
        "Movie"
          ? movies
          : series,
    },
  ]);
};

const open = () =>
  render(<TVActorPage personId='person-1' />, { wrapper: QueryWrapper });

describe("TVActorPage", () => {
  test("says who it is, and shows only the rows that hold something", async () => {
    answer([], [{ Id: "show", Name: "Show", Type: "Series" }]);
    await open();

    await screen.findByTestId("first");
    expect(screen.getByText("Jane Doe")).toBeTruthy();
    expect(screen.getByText("An actor.")).toBeTruthy();
    expect(screen.getByText("item_card.shows")).toBeTruthy();
    expect(screen.queryByText("item_card.movies")).toBeNull();
  });

  // The rows unmount what is far away: a first card mounting again would
  // otherwise pull the focus back to itself.
  test("asks for the focus once", async () => {
    answer([{ Id: "film", Name: "Film", Type: "Movie" }], []);
    await open();

    await fireEvent(await screen.findByTestId("first"), "focus");

    expect(screen.queryByTestId("first")).toBeNull();
    expect(screen.getByTestId("poster film")).toBeTruthy();
  });

  test("says so when the library has nothing with them", async () => {
    answer([], []);
    await open();

    expect(await screen.findByText("common.no_results")).toBeTruthy();
  });
});
