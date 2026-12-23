import { fireEvent, render, screen } from "@testing-library/react-native";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { StyleSheet } from "react-native";
import { TVPinInput } from "./TVPinInput";

// The buttons' focus animation reaches the session through the screensaver's timer.
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("react-i18next", () =>
  jest.requireActual("@/test-utils/realI18next"),
);

// Real interpolation for the digit-count assertions; missing keys still answer
// with their key, so the identity-based cases below are unaffected.
beforeAll(() =>
  i18next.use(initReactI18next).init({
    lng: "en",
    resources: {
      en: {
        translation: {
          pin: { digits_entered: "{{count}} of {{total}} digits entered" },
        },
      },
    },
  }),
);

const mockTypography = { body: 0, callout: 0 };
// The real scale reads the settings atom, which loads the whole settings UI.
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => mockTypography,
}));

// What useScaledTVTypography returns for body on a 1920x1080 Apple TV.
test.each([19, 27, 31])(
  "sizes its digits from the TV's text size",
  async (body) => {
    Object.assign(mockTypography, { body });
    await render(<TVPinInput value='' onChangeText={() => {}} />);

    const digit = StyleSheet.flatten(screen.getByText("1").props.style);
    expect(digit.fontSize).toBe(body);
  },
);

test("enters digits from the remote-driven pad instead of opening a text input", async () => {
  const onChangeText = jest.fn();
  await render(<TVPinInput value='1' onChangeText={onChangeText} />);

  expect(screen.queryByPlaceholderText("Enter 4-digit PIN")).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "2" }));

  expect(onChangeText).toHaveBeenCalledWith("12");
});

test("deletes a digit from the remote-driven pad", async () => {
  const onChangeText = jest.fn();
  await render(<TVPinInput value='12' onChangeText={onChangeText} />);

  await fireEvent.press(screen.getByRole("button", { name: "common.delete" }));

  expect(onChangeText).toHaveBeenCalledWith("1");
});

test.each(["3", "common.delete"])(
  "keeps %s focusable but ignores its press while the pad is disabled",
  async (name) => {
    const onChangeText = jest.fn();
    await render(
      <TVPinInput value='12' onChangeText={onChangeText} disabled />,
    );

    const button = screen.getByRole("button", { name });
    expect(button.props.focusable).toBe(true);
    expect(button.props.disabled).not.toBe(true);
    await fireEvent.press(button);
    expect(onChangeText).not.toHaveBeenCalled();
  },
);

test("ignores backspace alone when the PIN is empty", async () => {
  const onChangeText = jest.fn();
  await render(<TVPinInput value='' onChangeText={onChangeText} />);

  await fireEvent.press(screen.getByRole("button", { name: "common.delete" }));
  expect(onChangeText).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "1" }));
  expect(onChangeText).toHaveBeenCalledWith("1");
});

test("does not enter past the PIN length", async () => {
  const onChangeText = jest.fn();
  await render(<TVPinInput value='1234' onChangeText={onChangeText} />);

  await fireEvent.press(screen.getByRole("button", { name: "5" }));

  expect(onChangeText).not.toHaveBeenCalled();
});

test("exposes the entered digit count, not the digits, to screen readers", async () => {
  await render(<TVPinInput value='12' onChangeText={() => {}} />);

  expect(screen.getByLabelText("2 of 4 digits entered")).toBeTruthy();
  expect(screen.queryByLabelText("12")).toBeNull();
});
