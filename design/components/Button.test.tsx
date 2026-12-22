import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { tide } from "../colors";
import { Button } from "./Button";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

const fillOf = (label: string) =>
  StyleSheet.flatten(screen.getByRole("button", { name: label }).props.style);
const textOf = (label: string) =>
  StyleSheet.flatten(screen.getByText(label).props.style);

test("a primary button writes its label for the accent fill", async () => {
  await render(<Button label='Request' onPress={() => {}} />);

  expect(fillOf("Request").backgroundColor).toBe(tide.accent);
  expect(textOf("Request").color).toBe(tide.onAccent);
});

// "Select seasons" is the instruction as well as the button: dimmed with the
// fill, a dark label could not be read.
test("a disabled primary button stays readable", async () => {
  await render(<Button label='Select seasons' onPress={() => {}} disabled />);

  expect(fillOf("Select seasons").backgroundColor).toBe(tide.surface2);
  expect(fillOf("Select seasons").opacity ?? 1).toBe(1);
  expect(textOf("Select seasons").color).toBe(tide.text2);
});
