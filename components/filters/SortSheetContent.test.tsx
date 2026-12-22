import { fireEvent, render, screen } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import {
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
} from "@/utils/atoms/filters";
import { SortSheetContent } from "./SortSheetContent";

jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));
jest.mock("@/utils/atoms/settings", () => ({ useSettings: () => ({}) }));

const onChange = jest.fn();
const onClose = jest.fn();

const openSheet = () =>
  render(
    <SortSheetContent
      options={sortOptionsFor("movies")}
      sortBy={SortByOption.SortName}
      sortOrder={SortOrderOption.Ascending}
      onChange={onChange}
      onClose={onClose}
    />,
  );

beforeEach(() => {
  jest.useFakeTimers();
  onChange.mockReset();
  onClose.mockReset();
});
afterEach(() => jest.useRealTimers());

test("one tap on a date sorts by it, newest first, and closes", async () => {
  await openSheet();
  await fireEvent.press(screen.getByText("Date added"));

  expect(onChange).toHaveBeenCalledWith(
    SortByOption.DateCreated,
    SortOrderOption.Descending,
  );
  jest.runAllTimers();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("turns the sort in use around", async () => {
  await openSheet();
  await fireEvent.press(screen.getByText("library.filters.order_z_to_a"));

  expect(onChange).toHaveBeenCalledWith(
    SortByOption.SortName,
    SortOrderOption.Descending,
  );
});

test("a tap on the sort in use keeps its order", async () => {
  await openSheet();
  await fireEvent.press(screen.getByText("Name"));

  expect(onChange).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("keeps the rare sorts behind one more tap", async () => {
  await openSheet();
  expect(screen.queryByText("Studio")).toBeNull();

  await fireEvent.press(screen.getByText("library.filters.more_sorts"));
  expect(screen.getByText("Studio")).toBeTruthy();
});
