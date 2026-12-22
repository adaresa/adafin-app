import { render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { IntroSheet } from "./IntroSheet";

jest.mock("@/features/manhwa/session/state", () => ({
  manhwaTabVisibleAtom: jest.requireActual("jotai").atom(false),
}));
jest.mock("@gorhom/bottom-sheet", () => {
  const Shown = ({ children }: PropsWithChildren) => children;
  return {
    BottomSheetBackdrop: () => null,
    BottomSheetModal: Shown,
    BottomSheetScrollView: Shown,
  };
});
jest.mock("@/components/Button", () => ({ Button: () => null }));

const renderIntro = async (manhwa: boolean) => {
  const store = createStore();
  store.set(manhwaTabVisibleAtom as never, manhwa as never);
  await render(
    <Provider store={store}>
      <IntroSheet />
    </Provider>,
  );
};

test("welcomes with what the app does: watch, read and download", async () => {
  await renderIntro(true);

  expect(
    screen.getAllByText(/^home\.intro\./).map((line) => line.props.children),
  ).toEqual([
    "home.intro.welcome",
    "home.intro.watch",
    "home.intro.read",
    "home.intro.download",
  ]);
});

test("does not promise manhwa on a server without it", async () => {
  await renderIntro(false);

  expect(screen.queryByText("home.intro.read")).toBeNull();
  expect(screen.getByText("home.intro.watch")).toBeTruthy();
});
