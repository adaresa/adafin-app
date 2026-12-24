import { Permission } from "@/features/seerr/permissions";
import { MediaStatus } from "@/features/seerr/types";
import { AddTitlesSection } from "./AddTitlesSection.web";
import type { SeerrTitle } from "./model";

const { renderToStaticMarkup } = jest.requireActual("react-dom/server");
const { JSDOM } = jest.requireActual("jsdom");

let mockPermissions = 0;
jest.mock("./WebPosterGrid.module.css", () => ({}));
jest.mock("./WebSection.module.css", () => ({}));
jest.mock("./WebRequestCard.module.css", () => ({}));
jest.mock("@/design/components/TideIcon", () => ({
  TideIcon: ({ name }: { name: string }) => `[${name}]`,
}));
jest.mock("@/features/home/WebCard", () => ({
  WebCard: ({ card }: { card: { title: string } }) => card.title,
}));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrUser: { permissions: mockPermissions } }),
}));

const FILM = { id: 1, mediaType: "movie", title: "A Film" } as SeerrTitle;
const SHOW = { id: 2, mediaType: "tv", name: "A Show" } as SeerrTitle;
const ASKED = {
  id: 3,
  mediaType: "movie",
  title: "Asked",
  mediaInfo: { status: MediaStatus.PENDING },
} as SeerrTitle;

/** What each poster says, in order. */
const posters = (permissions: number) => {
  mockPermissions = permissions;
  const html: string = renderToStaticMarkup(
    <AddTitlesSection
      titles={[FILM, SHOW, ASKED]}
      first
      onOpen={() => undefined}
    />,
  );
  const { document } = new JSDOM(html).window;
  const grid = document.querySelector("section > div:last-child");
  return {
    caption: document.body.textContent.includes("adafin.search.add_caption"),
    posters: Array.from<Element, string | null>(
      grid.children,
      (poster) => poster.textContent,
    ),
  };
};

const REQUESTED = "adafin.search.status.requested";

test("a poster offers a request only to those who may make it", () => {
  const asked = `Asked${REQUESTED}`;
  expect(posters(0)).toEqual({
    caption: false,
    posters: ["A Film", "A Show", asked],
  });
  expect(posters(Permission.REQUEST_MOVIE)).toEqual({
    caption: true,
    posters: ["A Film[add]", "A Show", asked],
  });
  expect(posters(Permission.REQUEST).posters).toEqual([
    "A Film[add]",
    "A Show[add]",
    asked,
  ]);
});
