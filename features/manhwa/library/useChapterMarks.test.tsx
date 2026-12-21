import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Alert } from "react-native";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { useChapterMarks } from "./useChapterMarks";

const mockMarkRead = jest.fn();
jest.mock("@/features/manhwa/progress/markChapters", () => ({
  markChaptersRead: (...args: unknown[]) => mockMarkRead(...args),
  markChapterUnread: () => Promise.resolve(),
}));
jest.mock("./queries", () => ({
  useManhwaContext: () => ({ server: "server", userId: "user" }),
}));

const chapters: Chapter[] = [true, false, false].map((completed, index) => ({
  id: `BOOK${index + 1}`,
  number: String(index + 1),
  numberSort: index + 1,
  pagesCount: 10,
  ...(completed ? { progress: { page: 1, completed } } : {}),
}));

const marks = async () => {
  const client = new QueryClient();
  const { result } = await renderHook(
    () => useChapterMarks("SERIES1", chapters),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return (index: number) => result.current(chapters[index]);
};

test("a chapter offers only the marks that change something", async () => {
  const of = await marks();
  const labels = (index: number) => of(index).map((item) => item.label);
  expect(labels(0)).toEqual(["adafin.manhwa.mark_unread"]);
  expect(labels(1)).toEqual(["adafin.manhwa.mark_read"]);
  expect(labels(2)).toEqual([
    "adafin.manhwa.mark_read",
    "adafin.manhwa.mark_earlier_read",
  ]);
});

test("earlier chapters are marked after asking, the read ones left alone", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  (await marks())(2)[1].run();
  expect(mockMarkRead).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  expect(mockMarkRead).toHaveBeenCalledWith(
    expect.objectContaining({ seriesId: "SERIES1" }),
    [chapters[1]],
  );
});
