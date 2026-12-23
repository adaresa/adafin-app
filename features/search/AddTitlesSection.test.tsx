import { fireEvent, render, screen } from "@testing-library/react-native";
import { Permission } from "@/features/seerr/permissions";

import { AddTitlesSection } from "./AddTitlesSection";
import type { SeerrTitle } from "./model";

let mockPermissions = 0;
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/design/components/CardImage", () => ({ CardImage: () => null }));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrUser: { permissions: mockPermissions } }),
}));

const FILM = { id: 1, mediaType: "movie", title: "A Film" } as SeerrTitle;
const SHOW = { id: 2, mediaType: "tv", name: "A Show" } as SeerrTitle;
const REQUEST = "adafin.search.request";
const CAPTION = "adafin.search.add_caption";
const FOOTNOTE = "adafin.search.add_footnote";

const show = async (permissions: number) => {
  mockPermissions = permissions;
  const onOpen = jest.fn();
  await render(
    <AddTitlesSection titles={[FILM, SHOW]} first onOpen={onOpen} />,
  );
  return onOpen;
};

test("an account that may not request sees the titles and no offer", async () => {
  const onOpen = await show(0);
  for (const offer of [REQUEST, CAPTION, FOOTNOTE]) {
    expect(screen.queryByText(offer)).toBeNull();
  }
  await fireEvent.press(screen.getByText("A Film"));
  expect(onOpen).toHaveBeenCalledWith(FILM);
});

test("one that may request films only gets the button on films", async () => {
  const onOpen = await show(Permission.REQUEST_MOVIE);
  expect(screen.getByText(CAPTION)).toBeTruthy();
  expect(screen.getByText(FOOTNOTE)).toBeTruthy();
  await fireEvent.press(screen.getByText(REQUEST));
  expect(onOpen).toHaveBeenCalledWith(FILM);
});

test("one that may request anything gets it on both", async () => {
  await show(Permission.REQUEST);
  expect(screen.getAllByText(REQUEST)).toHaveLength(2);
});
