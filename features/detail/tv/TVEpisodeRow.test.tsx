import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { TVEpisodeRow } from "./TVEpisodeRow";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);

const RN = jest.requireActual("react-native");
Object.defineProperty(RN, "TVFocusGuideView", {
  value: RN.View,
  configurable: true,
});

const episode = (
  number: number,
  name: string,
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: name,
  Name: name,
  Type: "Episode",
  IndexNumber: number,
  ParentIndexNumber: 1,
  LocationType: "FileSystem",
  ...extra,
});

const onPress = jest.fn();
const onLongPress = jest.fn();
const row = (props: Partial<Parameters<typeof TVEpisodeRow>[0]> = {}) => (
  <TVEpisodeRow
    episodes={[]}
    emptyText='No episodes'
    onPress={onPress}
    onLongPress={onLongPress}
    {...props}
  />
);

beforeEach(() => jest.clearAllMocks());

test("names each episode by its number and says what it is about", async () => {
  await render(
    row({ episodes: [episode(1, "Pilot", { Overview: "It begins." })] }),
  );
  // Without a picture its card carries the name too.
  expect(screen.getAllByText("1. Pilot")).toHaveLength(2);
  expect(screen.getByText("It begins.")).toBeTruthy();
});

// A season list includes the episodes the library has no file for when the
// user asks for missing episodes. Nothing told them apart from the others.
test("marks the episodes that have no file to play", async () => {
  await render(
    row({
      episodes: [
        episode(1, "Aired"),
        episode(2, "Lost", {
          LocationType: "Virtual",
          PremiereDate: "2020-01-01T00:00:00.0000000Z",
        }),
        episode(3, "Soon", {
          LocationType: "Virtual",
          PremiereDate: "2099-01-01T00:00:00.0000000Z",
        }),
      ],
    }),
  );
  expect(screen.getAllByText("item_card.missing")).toHaveLength(1);
  expect(screen.getAllByText("item_card.not_yet_aired")).toHaveLength(1);
});

test("hands over the episode that is pressed, and held", async () => {
  const pilot = episode(1, "Pilot");
  await render(row({ episodes: [pilot] }));
  const card = screen.getByRole("button");
  await fireEvent.press(card);
  expect(onPress).toHaveBeenCalledWith(pilot);
  await fireEvent(card, "longPress");
  expect(onLongPress).toHaveBeenCalledWith(pilot);
});

// A season said it had no episodes while they were still on their way (seen
// on an Android TV, 2026-11-03), then showed them.
test("holds the row while the episodes load, and only then calls it empty", async () => {
  const view = await render(row({ loading: true }));
  expect(screen.queryByText("No episodes")).toBeNull();
  // Drawn, but not read aloud.
  expect(screen.queryByTestId("tv-episodes-skeleton")).toBeNull();
  expect(
    screen.getByTestId("tv-episodes-skeleton", { includeHiddenElements: true }),
  ).toBeTruthy();

  await view.rerender(row());
  expect(screen.getByText("No episodes")).toBeTruthy();
});
