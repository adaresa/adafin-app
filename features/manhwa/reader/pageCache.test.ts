import type { ManhwaTransport } from "@/features/manhwa/session/transport";
import {
  closePages,
  heldPage,
  openPages,
  pageToDiskCache,
  releasePages,
} from "./pageCache.web";

const session = {
  imageHeaders: () => ({ Authorization: "x" }),
} as unknown as ManhwaTransport;
const load = pageToDiskCache(session);
const real = {
  fetch: global.fetch,
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
};

beforeEach(() => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    blob: async () => ({}),
  })) as unknown as typeof fetch;
  let made = 0;
  URL.createObjectURL = () => `blob:${++made}`;
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => {
  closePages();
  releasePages();
});
afterAll(() => {
  global.fetch = real.fetch;
  URL.createObjectURL = real.createObjectURL;
  URL.revokeObjectURL = real.revokeObjectURL;
});

test("the next chapter keeps the pages fetched ahead for it", async () => {
  openPages(["a1"]);
  await load("a1");
  await load("b1");
  closePages();
  openPages(["b1", "b2"]);
  releasePages();
  expect(heldPage("a1")).toBeUndefined();
  expect(heldPage("b1")).toBeDefined();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
});

test("leaving the reader gives back everything, pages fetched ahead too", async () => {
  openPages(["a1"]);
  await load("a1");
  await load("b1");
  closePages();
  releasePages();
  expect(heldPage("a1")).toBeUndefined();
  expect(heldPage("b1")).toBeUndefined();
});

test("a page that arrives after the reader closed is not kept", async () => {
  openPages(["a1"]);
  const late = load("a1");
  closePages();
  releasePages();
  expect(await late).toBe(false);
  expect(heldPage("a1")).toBeUndefined();
});
