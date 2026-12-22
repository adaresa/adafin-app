import { renderHook } from "@testing-library/react-native";
import { Alert } from "react-native";
import {
  chooseAction,
  showActionSheetWithOptions,
} from "@/test-utils/actionSheet";
import { stubReactNative } from "@/test-utils/reactNative";
import { useConfirmLogOut } from "./useConfirmLogOut";

const mockLogout = jest.fn();
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ logout: mockLogout }),
}));

const ask = async (OS: "ios" | "android") => {
  stubReactNative({ OS });
  const { result } = await renderHook(() => useConfirmLogOut());
  result.current();
};

beforeEach(() => {
  mockLogout.mockClear();
  showActionSheetWithOptions.mockClear();
});

// The system's alert had white buttons on white on a phone in light mode.
test("asks in the app's own sheet on Android, and logs out only on yes", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await ask("android");
  expect(alert).not.toHaveBeenCalled();

  chooseAction(1);
  expect(mockLogout).not.toHaveBeenCalled();
  chooseAction(0);
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

test("keeps the system's alert on the iPhone", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await ask("ios");
  expect(alert).toHaveBeenCalledTimes(1);
  expect(showActionSheetWithOptions).not.toHaveBeenCalled();
});
