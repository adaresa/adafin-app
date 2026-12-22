import { fireEvent, render, screen } from "@testing-library/react-native";
import type { PropsWithChildren, ReactNode } from "react";
import { Platform } from "react-native";
import { useActionSheet } from "@/hooks/useActionSheet";
import { showActionSheetWithOptions } from "@/test-utils/actionSheet";
import { ActionSheetHost } from "./ActionSheetHost";

jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));

/** The global modal, whose sheet is gone only when `land` says so. */
let mockContent: ReactNode = null;
let mockWaiting: (() => void)[] = [];
const mockHide = jest.fn();
jest.mock("@/providers/GlobalModalProvider", () => {
  const modal = {
    showModal: (content: ReactNode) => {
      mockContent = content;
    },
    hideModal: () => mockHide(),
    afterModalClosed: (run: () => void) => mockWaiting.push(run),
  };
  return { useGlobalModal: () => modal };
});
const land = () => {
  for (const run of mockWaiting.splice(0)) run();
};

let show: ReturnType<typeof useActionSheet>["showActionSheetWithOptions"];
const Poster = () => {
  show = useActionSheet().showActionSheetWithOptions;
  return null;
};

const platform = Platform.OS;
const start = async (os: "ios" | "android") => {
  Platform.OS = os;
  await render(
    <>
      <Poster />
      <ActionSheetHost />
    </>,
  );
};

beforeEach(() => {
  mockContent = null;
  mockWaiting = [];
  mockHide.mockClear();
  showActionSheetWithOptions.mockClear();
});
afterEach(() => {
  Platform.OS = platform;
});

const LIST = {
  title: "Charade",
  options: ["Go to movie", "Remove", "Cancel"],
  destructiveButtonIndex: 1,
  cancelButtonIndex: 2,
};

test("answers with the row tapped, once the sheet is gone", async () => {
  await start("android");
  const answer = jest.fn();
  show(LIST, answer);
  await render(mockContent as React.ReactElement);

  expect(screen.getByText("Charade")).toBeTruthy();
  await fireEvent.press(screen.getByText("Remove"));
  await fireEvent.press(screen.getByText("Go to movie"));
  expect(mockHide).toHaveBeenCalledTimes(1);
  expect(answer).not.toHaveBeenCalled();

  land();
  expect(answer).toHaveBeenCalledTimes(1);
  expect(answer).toHaveBeenCalledWith(1);
});

// useItemActionSheet's caller waits for the answer to unmount.
test("a sheet swiped away answers with Cancel", async () => {
  await start("android");
  const answer = jest.fn();
  show(LIST, answer);
  land();
  expect(answer).toHaveBeenCalledWith(2);
});

test("a list has no Cancel row, a question keeps it", async () => {
  await start("android");
  show(LIST, jest.fn());
  const list = await render(mockContent as React.ReactElement);
  expect(screen.queryByText("Cancel")).toBeNull();
  await list.unmount();

  const answer = jest.fn();
  show(
    {
      title: "Delete playlist?",
      options: ["Delete", "Cancel"],
      destructiveButtonIndex: 0,
      cancelButtonIndex: 1,
    },
    answer,
  );
  await render(mockContent as React.ReactElement);
  await fireEvent.press(screen.getByText("Cancel"));
  land();
  expect(answer).toHaveBeenLastCalledWith(1);
});

test("a question with several answers keeps its Cancel", async () => {
  await start("android");
  show(
    {
      message: "Which downloads?",
      options: ["Watched", "All", "Cancel"],
      cancelButtonIndex: 2,
    },
    jest.fn(),
  );
  await render(mockContent as React.ReactElement);
  expect(screen.getByText("Cancel")).toBeTruthy();
});

test("marks the choice in use", async () => {
  await start("android");
  show(
    {
      options: ["Last read", "Title", "Cancel"],
      cancelButtonIndex: 2,
      checkedButtonIndex: 1,
    },
    jest.fn(),
  );
  await render(mockContent as React.ReactElement);
  expect(screen.getByRole("radio", { name: "Title" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Last read" })).not.toBeChecked();
});

test("the iPhone keeps the system's sheet", async () => {
  await start("ios");
  show(LIST, jest.fn());
  expect(mockContent).toBeNull();
  expect(showActionSheetWithOptions).toHaveBeenCalledTimes(1);
});
