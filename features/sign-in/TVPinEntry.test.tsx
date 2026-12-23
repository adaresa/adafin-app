import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, StyleSheet } from "react-native";
import { tide } from "@/design/colors";
import { TVPinEntry } from "./TVPinEntry";

// The buttons' focus animation reaches the session through the screensaver's timer.
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ body: 20, callout: 20, title: 30 }),
}));
const mockVerifyAccountPIN: jest.Mock = jest.fn(async () => false);
jest.mock("@/utils/secureCredentials", () => ({
  verifyAccountPIN: (...args: unknown[]) => mockVerifyAccountPIN(...args),
}));

const DIGITS = "0123456789";

const entry = (
  props: Partial<React.ComponentProps<typeof TVPinEntry>> = {},
) => (
  <TVPinEntry
    serverUrl='https://server'
    userId='user'
    onSuccess={() => {}}
    {...props}
  />
);

const enter = async (pin: string) => {
  for (const digit of pin) {
    await fireEvent.press(screen.getByRole("button", { name: digit }));
  }
};

const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

/** The dots, by their fill. */
const wrongDots = () =>
  screen
    .getByLabelText("pin.digits_entered")
    .children.filter(
      (dot) =>
        typeof dot === "object" &&
        StyleSheet.flatten(dot.props.style).backgroundColor === tide.danger,
    ).length;

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["performance"] });
  mockVerifyAccountPIN.mockReset().mockImplementation(async () => false);
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("starts the remote on the 1", async () => {
  await render(entry());
  for (const name of DIGITS) {
    expect(
      screen.getByRole("button", { name }).props.hasTVPreferredFocus ?? false,
    ).toBe(name === "1");
  }
});

// The pressed digit holds the focus when the check starts: disabling it would
// destroy the focus with nothing to hand it back.
test("keeps every key focusable through a wrong PIN, then clears it", async () => {
  const check = Promise.withResolvers<boolean>();
  mockVerifyAccountPIN.mockReturnValue(check.promise);
  await render(entry());
  await enter("1111");
  expect(mockVerifyAccountPIN).toHaveBeenCalledWith(
    "https://server",
    "user",
    "1111",
  );
  const expectFocusable = () => {
    for (const name of DIGITS) {
      const key = screen.getByRole("button", { name });
      expect(key.props.focusable).toBe(true);
      expect(key.props.disabled).not.toBe(true);
    }
  };
  expectFocusable();

  await act(async () => check.resolve(false));
  expect(wrongDots()).toBe(4);
  await advance(300);
  expect(wrongDots()).toBe(0);
  expectFocusable();
  // The dots are gone; the words stay until the next try.
  expect(screen.getByText("pin.invalid_pin")).toBeTruthy();
  await enter("2");
  expect(screen.queryByText("pin.invalid_pin")).toBeNull();
});

test("a check that answers after the panel closed signs nobody in", async () => {
  const check = Promise.withResolvers<boolean>();
  mockVerifyAccountPIN.mockReturnValue(check.promise);
  const onSuccess = jest.fn();
  const { unmount } = await render(entry({ onSuccess }));
  await enter("1234");
  await unmount();
  await act(async () => check.resolve(true));
  expect(onSuccess).not.toHaveBeenCalled();
});

test("offers to forget the PIN only where that can be done, and asks first", async () => {
  const { rerender } = await render(entry());
  expect(screen.queryByText("pin.forgot_pin")).toBeNull();

  const onForgotPIN = jest.fn();
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await rerender(entry({ onForgotPIN }));
  await fireEvent.press(screen.getByText("pin.forgot_pin"));
  expect(onForgotPIN).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  expect(onForgotPIN).toHaveBeenCalledTimes(1);
});
