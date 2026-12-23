import { render, screen } from "@testing-library/react-native";
import {
  TVLibraryToolbar,
  type TVLibraryToolbarAction,
} from "./TVLibraryToolbar";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);

const action = (
  key: string,
  overrides: Partial<TVLibraryToolbarAction> = {},
): TVLibraryToolbarAction => ({
  key,
  label: key,
  onPress: () => {},
  ...overrides,
});

const preferred = (label: string) =>
  screen.getByLabelText(label).props.hasTVPreferredFocus;

describe("TVLibraryToolbar", () => {
  test("shows the library's name, its actions and what is filtered", async () => {
    await render(
      <TVLibraryToolbar
        title='Movies'
        actions={[action("Sort"), action("Filters")]}
        summary='Audio languages: Japanese'
      />,
    );

    expect(screen.getByText("Movies")).toBeTruthy();
    expect(screen.getByText("Sort")).toBeTruthy();
    expect(screen.getByText("Filters")).toBeTruthy();
    expect(screen.getByText("Audio languages: Japanese")).toBeTruthy();
  });

  test("the page opens on the first action", async () => {
    await render(
      <TVLibraryToolbar
        title='Movies'
        actions={[action("Sort"), action("Filters")]}
      />,
    );

    expect(preferred("Sort")).toBe(true);
    expect(preferred("Filters")).toBe(false);
  });

  // A playlist's Play all waits for its videos. With the focus asked for by a
  // button that cannot take it, tvOS fell back to Home's tab.
  test("on the first that can be pressed while others wait for the grid", async () => {
    await render(
      <TVLibraryToolbar
        title='Road trip'
        actions={[action("Play all", { disabled: true }), action("Sort")]}
      />,
    );

    expect(preferred("Play all")).toBe(false);
    expect(preferred("Sort")).toBe(true);
  });
});
