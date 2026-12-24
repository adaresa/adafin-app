import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { PersonPage } from "./PersonPage.web";

// React Native's jest setup and the jsdom environment don't go together: only the page is borrowed.
const { JSDOM } = require("jsdom");
const { window: dom } = new JSDOM();
Object.assign(globalThis, {
  document: dom.document,
  HTMLIFrameElement: dom.HTMLIFrameElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const PAGE = 16;
const mockPerson: { current?: { Id: string; Name: string } } = {};
const mockFetchTitles = jest.fn();

jest.mock("./usePerson", () => ({
  PERSON_TITLES_PAGE_SIZE: 16,
  usePerson: () => ({
    person: mockPerson.current,
    isLoading: !mockPerson.current,
    refetch: jest.fn(),
    fetchTitles: mockFetchTitles,
  }),
}));
jest.mock("./useDetailHeader", () => ({ useDetailHeader: () => {} }));
jest.mock("./DetailLoadFailed", () => ({ DetailLoadFailed: () => null }));
jest.mock("@/features/shell/usePageTitle", () => ({ usePageTitle: () => {} }));
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("@/design/components/EmptyState", () => ({
  EmptyState: ({ title }: { title: string }) => title,
}));
jest.mock("@/features/home/WebCard", () => ({
  WebCard: ({ card }: { card: { title: string } }) => <i>{card.title}</i>,
  WebCardSkeleton: () => null,
}));

/** The query client tells its readers a moment later. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

/** The ends being watched; `reach` scrolls to them. */
const watched = new Set<() => void>();
const reach = async () => {
  await act(async () => {
    for (const run of [...watched]) run();
  });
  await settle();
};

const titles = (from: number) =>
  Array.from({ length: PAGE }, (_, i) => ({
    Id: `t${from + i}`,
    Name: `Title ${from + i}`,
    Type: "Movie",
  }));

let page: HTMLElement;
let root: { render: (node: ReactNode) => void; unmount: () => void };
const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
    },
  },
});
const draw = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <PersonPage personId='p' />
      </QueryClientProvider>,
    ),
  );
const shown = () => page.querySelectorAll("i").length;

beforeEach(() => {
  watched.clear();
  client.clear();
  mockPerson.current = undefined;
  mockFetchTitles.mockImplementation(async ({ pageParam }) =>
    titles(pageParam),
  );
  globalThis.IntersectionObserver = class {
    private run: () => void;
    constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
      this.run = () => seen([{ isIntersecting: true }]);
    }
    observe() {
      watched.add(this.run);
    }
    disconnect() {
      watched.delete(this.run);
    }
  } as unknown as typeof IntersectionObserver;
  page = document.createElement("div");
  root = require("react-dom/client").createRoot(page);
});
afterEach(() => act(async () => root.unmount()));

it("goes on past the first titles when they are known before the person", async () => {
  // Known already, as when the page is opened again.
  client.setQueryData(["actor", "titles", "p"], {
    pages: [titles(0)],
    pageParams: [0],
  });
  await draw();
  mockPerson.current = { Id: "p", Name: "Ada" };
  await draw();
  expect(shown()).toBe(PAGE);

  await reach();
  expect(shown()).toBe(2 * PAGE);
  await reach();
  expect(shown()).toBe(3 * PAGE);
});

it("does not ask again by itself after a page fails", async () => {
  mockPerson.current = { Id: "p", Name: "Ada" };
  await draw();
  await settle();
  mockFetchTitles.mockRejectedValue(new Error("offline"));
  await reach();
  const asked = mockFetchTitles.mock.calls.length;
  await reach();
  await reach();
  expect(mockFetchTitles).toHaveBeenCalledTimes(asked);
  expect(shown()).toBe(PAGE);
  expect(page.textContent).toContain("home.retry");
});

it("says so when no titles could be loaded", async () => {
  mockPerson.current = { Id: "p", Name: "Ada" };
  mockFetchTitles.mockRejectedValue(new Error("offline"));
  await draw();
  await settle();
  expect(page.textContent).toContain("common.something_went_wrong");
});
