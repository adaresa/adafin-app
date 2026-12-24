import type { leaveReader as Leave } from "./leaveReader.web";

jest.mock("@/features/manhwa/library/navigation", () => ({
  manhwaSeriesHref: (id: string) => `/series/${id}`,
}));

const load = (pathname: string) => {
  let leave: typeof Leave | undefined;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { pathname } },
  });
  jest.isolateModules(() => {
    leave = require("./leaveReader.web").leaveReader;
  });
  return leave as typeof Leave;
};
const router = (canGoBack: boolean) =>
  ({
    canGoBack: () => canGoBack,
    back: jest.fn(),
    replace: jest.fn(),
  }) as unknown as Parameters<typeof Leave>[0] & {
    back: jest.Mock;
    replace: jest.Mock;
  };

const real = Object.getOwnPropertyDescriptor(globalThis, "window");
afterAll(() => {
  if (real) Object.defineProperty(globalThis, "window", real);
});

test("in a browser, leaving a reloaded reader opens the series, once", () => {
  const leave = load("/adafin/web/app/manhwa-reader/c1");
  const first = router(true);
  leave(first, "s1");
  expect(first.replace).toHaveBeenCalledWith("/series/s1");
  expect(first.back).not.toHaveBeenCalled();
  const second = router(true);
  leave(second, "s1");
  expect(second.back).toHaveBeenCalled();
});

test("in a browser, leaving a reader opened from a page goes back to it", () => {
  const leave = load("/adafin/web/app/read");
  const from = router(true);
  leave(from, "s1");
  expect(from.back).toHaveBeenCalled();
});
