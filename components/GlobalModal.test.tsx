import { act, render, screen } from "@testing-library/react-native";
import { useContext } from "react";
import { Dimensions, Text } from "react-native";
import { SheetMarginContext } from "@/components/common/SheetContent";
import {
  type GlobalModalContextType,
  GlobalModalProvider,
  useGlobalModal,
  useGlobalModalSheet,
} from "@/providers/GlobalModalProvider";
import { GlobalModal } from "./GlobalModal";

/** The library's sheet as far as closing goes: down only when `mockLand` says so. */
let mockLand = () => {};
let mockAccessible: boolean | undefined;
let mockStyle: { marginHorizontal?: number } = {};
jest.mock("@gorhom/bottom-sheet", () => {
  const React = jest.requireActual("react");
  return {
    BottomSheetBackdrop: () => null,
    BottomSheetModal: ({
      ref,
      children,
      onChange,
      onDismiss,
      accessible,
      style,
    }: any) => {
      mockAccessible = accessible;
      mockStyle = style;
      const [up, setUp] = React.useState(false);
      const closed = React.useRef(false);
      React.useImperativeHandle(ref, () => ({
        present: () => {
          closed.current = false;
          setUp(true);
        },
        // On a sheet already down it unmounts and reports at once.
        dismiss: () => {
          if (!closed.current) return;
          setUp(false);
          onDismiss();
        },
      }));
      mockLand = () => {
        closed.current = true;
        onChange(-1);
      };
      return up ? children : null;
    },
  };
});

let modal: GlobalModalContextType;
let drawn = 0;
const Grab = () => {
  modal = useGlobalModal();
  drawn += 1;
  return null;
};
let visible: boolean;
const GrabSheet = () => {
  visible = useGlobalModalSheet().isVisible;
  return null;
};

const frame = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));

const renderModal = () =>
  render(
    <GlobalModalProvider>
      <Grab />
      <GrabSheet />
      <GlobalModal />
    </GlobalModalProvider>,
  );

// More > Watch together opened its sheet after a fixed wait. On a slow phone
// the menu was still closing then, and took the new sheet down with it.
test("a sheet asked for from the menu opens once the menu is gone", async () => {
  await renderModal();
  await act(async () => modal.showModal(<Text>Menu</Text>));
  expect(screen.getByText("Menu")).toBeTruthy();

  await act(async () => {
    modal.afterModalClosed(() => modal.showModal(<Text>Watch together</Text>));
    modal.hideModal();
  });
  await frame();
  expect(screen.queryByText("Watch together")).toBeNull();

  await act(async () => mockLand());
  await frame();
  expect(screen.getByText("Watch together")).toBeTruthy();
  expect(visible).toBe(true);
});

// Every grid and button that can open a sheet drew again as one came and went.
test("a sheet opening leaves what can open one undrawn", async () => {
  await renderModal();
  const before = drawn;
  await act(async () => modal.showModal(<Text>Menu</Text>));
  expect(screen.getByText("Menu")).toBeTruthy();
  expect(drawn).toBe(before);
});

test("with no sheet up there is nothing to wait for", async () => {
  await renderModal();
  const run = jest.fn();
  modal.afterModalClosed(run);
  expect(run).toHaveBeenCalledTimes(1);
});

// VoiceOver read a sheet as one element, with none of its rows in reach.
test("what is in the sheet can be reached by a screen reader", async () => {
  await renderModal();
  expect(mockAccessible).toBe(false);
});

describe("on a wide window", () => {
  const Margin = () => <Text>{useContext(SheetMarginContext)}</Text>;
  const openAt = async (width: number) => {
    const size = { width, height: 400, scale: 2, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
    await renderModal();
    await act(async () => modal.showModal(<Margin />));
  };
  const before = {
    window: Dimensions.get("window"),
    screen: Dimensions.get("screen"),
  };
  afterEach(() => Dimensions.set(before));

  test("the sheet stops at 640 and its content knows what is left beside it", async () => {
    await openAt(900);
    expect(mockStyle.marginHorizontal).toBe(130);
    expect(screen.getByText("130")).toBeTruthy();
  });

  test("a phone held upright gets the whole width", async () => {
    await openAt(400);
    expect(mockStyle.marginHorizontal).toBe(0);
    expect(screen.getByText("0")).toBeTruthy();
  });
});
