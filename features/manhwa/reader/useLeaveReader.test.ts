import { renderHook } from "@testing-library/react-native";
import React from "react";
import type { useLeaveReader as Hook } from "./useLeaveReader.web";

const mockRouter = {
  canGoBack: () => true,
  back: jest.fn(),
  replace: jest.fn(),
};
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
jest.mock("@/features/manhwa/library/navigation", () => ({
  manhwaSeriesHref: (id: string) => `/series/${id}`,
}));

const READER = "/adafin/web/app/manhwa-reader/c1";
const SERIES = "/adafin/web/app/manhwa/series/s1";
const realEntries = performance.getEntriesByType;
const realLocation = Object.getOwnPropertyDescriptor(window, "location");

const goTo = (pathname: string) =>
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { pathname },
  });

/** The hook as a tab has it that was loaded at `pathname`. */
const load = (pathname: string) => {
  performance.getEntriesByType = () =>
    [{ name: `https://example.com${pathname}` }] as PerformanceEntry[];
  let hook: typeof Hook | undefined;
  jest.isolateModules(() => {
    // The renderer's own React: a second copy has no hooks to run.
    jest.doMock("react", () => React);
    hook = require("./useLeaveReader.web").useLeaveReader;
  });
  return hook as typeof Hook;
};

beforeEach(() => {
  jest.clearAllMocks();
  goTo(READER);
});
afterAll(() => {
  performance.getEntriesByType = realEntries;
  if (realLocation) Object.defineProperty(window, "location", realLocation);
  else Reflect.deleteProperty(window, "location");
});

test("leaving a reloaded reader opens the series, once", async () => {
  const useLeaveReader = load(READER);
  const first = await renderHook(() => useLeaveReader("s1"));
  first.result.current();
  expect(mockRouter.replace).toHaveBeenCalledWith("/series/s1");
  expect(mockRouter.back).not.toHaveBeenCalled();

  const second = await renderHook(() => useLeaveReader("s1"));
  second.result.current();
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

test("so does leaving the chapter after it", async () => {
  const useLeaveReader = load(READER);
  await (await renderHook(() => useLeaveReader("s1"))).unmount();
  (await renderHook(() => useLeaveReader("s1"))).result.current();
  expect(mockRouter.replace).toHaveBeenCalledWith("/series/s1");
});

test("after the browser's own Back, the next reader goes back to its page", async () => {
  const useLeaveReader = load(READER);
  const reloaded = await renderHook(() => useLeaveReader("s1"));
  goTo(SERIES);
  await reloaded.unmount();
  goTo(READER);
  (await renderHook(() => useLeaveReader("s1"))).result.current();
  expect(mockRouter.back).toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

test("leaving a reader opened from a page goes back to it", async () => {
  const useLeaveReader = load(SERIES);
  (await renderHook(() => useLeaveReader("s1"))).result.current();
  expect(mockRouter.back).toHaveBeenCalled();
});
