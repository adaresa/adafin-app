import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Button } from "@/components/Button";
import { tide } from "@/design/colors";

const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style);

test("a disabled accent button is neutral, not a dimmed accent", async () => {
  await render(
    <Button testID='log-in' disabled>
      Log in
    </Button>,
  );

  expect(styleOf("log-in").backgroundColor).toBe(tide.surface2);
  expect(styleOf("log-in").opacity ?? 1).toBe(1);
  expect(StyleSheet.flatten(screen.getByText("Log in").props.style).color).toBe(
    tide.text2,
  );
});

test("a loading accent button keeps its fill", async () => {
  await render(<Button testID='log-in' loading />);

  expect(styleOf("log-in").backgroundColor).toBe(tide.accent);
});
