import { fireEvent, render, screen } from "@testing-library/react-native";
import { TVSearchTabBadges } from "@/features/search/TVSearchTabBadges";

jest.mock("@/components/tv/hooks/useTVFocusAnimation", () => ({
  useTVFocusAnimation: () => ({
    focused: false,
    handleFocus: () => {},
    handleBlur: () => {},
    animatedStyle: {},
  }),
}));

const sort = { label: "A to Z", onPress: jest.fn() };

describe("TVSearchTabBadges", () => {
  test("shows one sort button beside the tabs", async () => {
    await render(
      <TVSearchTabBadges
        searchType='Library'
        setSearchType={() => {}}
        showDiscover
        sort={sort}
      />,
    );

    expect(screen.getByText("search.library")).toBeTruthy();
    await fireEvent.press(
      screen.getByLabelText("library.filters.sort_by: A to Z"),
    );
    expect(sort.onPress).toHaveBeenCalled();
  });

  // Without Seerr there are no tabs, but the Library results still sort.
  test("shows the sort without the tabs when there is no Discover", async () => {
    await render(
      <TVSearchTabBadges
        searchType='Library'
        setSearchType={() => {}}
        showDiscover={false}
        sort={sort}
      />,
    );

    expect(screen.queryByText("search.library")).toBeNull();
    expect(
      screen.getByLabelText("library.filters.sort_by: A to Z"),
    ).toBeTruthy();
  });

  test("shows nothing without Discover and without a search", async () => {
    await render(
      <TVSearchTabBadges
        searchType='Library'
        setSearchType={() => {}}
        showDiscover={false}
      />,
    );

    expect(screen.toJSON()).toBeNull();
  });
});
