import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { stubReactNative } from "@/test-utils/reactNative";
import { pressTVBack } from "@/test-utils/tvBackPress";
import { TVSaveAccountPanel } from "./TVSaveAccountPanel";

// The buttons' focus animation reaches the session through the screensaver's timer.
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ body: 20, callout: 20, title: 30 }),
}));
const mockRequestTVFocus = jest.fn();
jest.mock("@/utils/requestTVFocus", () => ({
  requestTVFocus: (view: unknown) => mockRequestTVFocus(view),
}));

const onSave = jest.fn();
const onClose = jest.fn();
const open = (allowPassword?: boolean) =>
  render(
    <TVSaveAccountPanel
      onClose={onClose}
      onSave={onSave}
      username='someone'
      allowPassword={allowPassword}
    />,
  );
const press = (name: string) =>
  fireEvent.press(screen.getByRole("button", { name }));

beforeEach(() => {
  stubReactNative({ isTV: true });
  jest.useFakeTimers({ doNotFake: ["performance"] });
  jest.clearAllMocks();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("saves without protection in one press, clear of the form's keyboard", async () => {
  const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
  await open();
  expect(dismiss).toHaveBeenCalled();
  await fireEvent.press(screen.getByText("save_account.no_protection"));
  expect(onSave).toHaveBeenCalledWith("none");
});

test("offers no password where the account may not have one", async () => {
  await open(false);
  expect(screen.getByText("save_account.pin_code")).toBeTruthy();
  expect(screen.queryByText("save_account.password")).toBeNull();
});

// Save can always be focused: a request for a view that leaves `disabled` in
// the same commit is lost.
test("saves a PIN once it is whole, and moves the remote to Save then", async () => {
  await open();
  await fireEvent.press(screen.getByText("save_account.pin_code"));
  await act(async () => {
    jest.advanceTimersByTime(100);
  });
  mockRequestTVFocus.mockClear();

  for (let i = 0; i < 3; i++) await press("1");
  await press("save_account.save_button");
  expect(onSave).not.toHaveBeenCalled();
  expect(mockRequestTVFocus).not.toHaveBeenCalled();

  await press("1");
  expect(mockRequestTVFocus).toHaveBeenCalledTimes(1);
  await press("save_account.save_button");
  expect(onSave).toHaveBeenCalledWith("pin", "1111");
});

test("Back leaves the PIN first, then the panel", async () => {
  await open();
  await fireEvent.press(screen.getByText("save_account.pin_code"));
  await act(async () => {
    pressTVBack();
  });
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByText("save_account.no_protection")).toBeTruthy();
  await act(async () => {
    pressTVBack();
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});
