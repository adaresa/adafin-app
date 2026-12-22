import { render, screen } from "@testing-library/react-native";
import { SyncPlayButton } from "./SyncPlayButton";

let mockState = { group: null as object | null, available: true };

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("@/features/syncplay/useSyncPlaySheet", () => ({
  useSyncPlaySheet: () => jest.fn(),
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => mockState,
}));

test("Home shows SyncPlay only inside a group", async () => {
  mockState = { group: null, available: true };
  const view = await render(<SyncPlayButton disc />);
  expect(screen.queryByTestId("syncplay-open")).toBeNull();

  mockState = { group: { GroupId: "g" }, available: true };
  await view.rerender(<SyncPlayButton disc />);
  expect(screen.getByTestId("syncplay-open")).toBeTruthy();
});
