import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { act, render } from "@testing-library/react-native";
import { createRef } from "react";
import { BackHandler, Platform } from "react-native";
import { SheetModal } from "./SheetModal";

const mockDismiss = jest.fn();
let mockProps: {
  onAnimate: (from: number, to: number, a: number, b: number) => void;
  onDismiss: () => void;
  accessible?: boolean;
};

jest.mock("@gorhom/bottom-sheet", () => {
  const { useImperativeHandle } = jest.requireActual("react");
  return {
    BottomSheetModal: ({ ref, ...props }: { ref: never }) => {
      useImperativeHandle(ref, () => ({ dismiss: mockDismiss }));
      mockProps = props as never;
      return null;
    },
  };
});

let backHandlers: (() => boolean)[];
/** Whether something took the back press; if not, it leaves the page. */
const pressBack = () => backHandlers.at(-1)?.() ?? false;
const animate = (from: number, to: number) =>
  act(async () => mockProps.onAnimate(from, to, 0, 0));

beforeEach(() => {
  mockDismiss.mockClear();
  backHandlers = [];
  jest.replaceProperty(Platform, "OS", "android");
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, handler) => {
      backHandlers.push(handler as () => boolean);
      return {
        remove: () => {
          backHandlers = backHandlers.filter(
            (other) => other !== (handler as () => boolean),
          );
        },
      };
    });
});
afterEach(() => jest.restoreAllMocks());

// With the download choices open, back left the film page.
test("Android's back closes an open sheet", async () => {
  await render(<SheetModal>{null}</SheetModal>);
  expect(pressBack()).toBe(false);

  await animate(-1, 0);

  expect(pressBack()).toBe(true);
  expect(mockDismiss).toHaveBeenCalledTimes(1);
});

test("a sheet on its way out leaves back to the page", async () => {
  await render(<SheetModal>{null}</SheetModal>);
  await animate(-1, 0);
  await animate(0, -1);

  expect(pressBack()).toBe(false);
});

test("a sheet taken off the page leaves back to the page", async () => {
  const view = await render(<SheetModal>{null}</SheetModal>);
  await animate(-1, 0);
  await view.unmount();

  expect(pressBack()).toBe(false);
});

test("its owner still gets the sheet and hears of it", async () => {
  const ref = createRef<BottomSheetModal>();
  const onAnimate = jest.fn();
  const onDismiss = jest.fn();
  await render(
    <SheetModal ref={ref} onAnimate={onAnimate} onDismiss={onDismiss}>
      {null}
    </SheetModal>,
  );
  await animate(-1, 0);
  await act(async () => mockProps.onDismiss());

  expect(onAnimate).toHaveBeenCalledWith(-1, 0, 0, 0);
  expect(onDismiss).toHaveBeenCalledTimes(1);
  ref.current?.dismiss();
  expect(mockDismiss).toHaveBeenCalledTimes(1);
});

// VoiceOver read a sheet as one element, with none of its rows in reach.
test("what is in a sheet can be reached by a screen reader", async () => {
  await render(<SheetModal>{null}</SheetModal>);
  expect(mockProps.accessible).toBe(false);
});
