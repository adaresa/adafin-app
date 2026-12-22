import { fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { TextField } from "./TextField";

test("a password is dots until its button shows it", async () => {
  await render(<TextField label='Password' password value='secret' />);
  const hidden = () =>
    screen.getByLabelText("Password").props.secureTextEntry as boolean;
  expect(hidden()).toBe(true);

  await fireEvent.press(screen.getByLabelText("adafin.design.show_password"));
  expect(hidden()).toBe(false);

  await fireEvent.press(screen.getByLabelText("adafin.design.hide_password"));
  expect(hidden()).toBe(true);
});

test("an example in the field does not hide its name from a screen reader", async () => {
  await render(<TextField label='Server address' example='your-server.com' />);

  expect(screen.getByLabelText("Server address").props.placeholder).toBe(
    "your-server.com",
  );
});

test("an error is shown and read out", async () => {
  const announce = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => {});
  const view = await render(<TextField label='Password' />);
  expect(announce).not.toHaveBeenCalled();

  await view.rerender(<TextField label='Password' error='Wrong password' />);

  expect(screen.getByText("Wrong password")).toBeTruthy();
  expect(announce).toHaveBeenCalledWith("Wrong password");
  announce.mockRestore();
});
