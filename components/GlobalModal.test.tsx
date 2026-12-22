import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import {
  type GlobalModalContextType,
  GlobalModalProvider,
  useGlobalModal,
} from "@/providers/GlobalModalProvider";
import { GlobalModal } from "./GlobalModal";

/** The library's sheet as far as closing goes: down only when `mockLand` says so. */
let mockLand = () => {};
let mockAccessible: boolean | undefined;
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
    }: any) => {
      mockAccessible = accessible;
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
const Grab = () => {
  modal = useGlobalModal();
  return null;
};

const frame = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));

const renderModal = () =>
  render(
    <GlobalModalProvider>
      <Grab />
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
  expect(modal.isVisible).toBe(true);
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
