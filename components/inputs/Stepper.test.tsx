import { fireEvent, render, screen } from "@testing-library/react-native";
import { Stepper } from "./Stepper";

const LESS = "adafin.design.decrease";
const MORE = "adafin.design.increase";

test("steps within its range, and says the value on both buttons", async () => {
  const onUpdate = jest.fn();
  await render(
    <Stepper
      value={55}
      step={10}
      min={0}
      max={60}
      appendValue='s'
      onUpdate={onUpdate}
    />,
  );

  await fireEvent.press(screen.getByLabelText(MORE));
  expect(onUpdate).toHaveBeenLastCalledWith(60);
  await fireEvent.press(screen.getByLabelText(LESS));
  expect(onUpdate).toHaveBeenLastCalledWith(45);
  expect(screen.getByLabelText(MORE).props.accessibilityValue).toEqual({
    text: "55s",
  });
});

test("stops at the end of its range, and while it is locked", async () => {
  const onUpdate = jest.fn();
  const range = { step: 5, min: 0, max: 60, onUpdate };
  const view = await render(<Stepper value={60} {...range} />);
  await fireEvent.press(screen.getByLabelText(MORE));

  await view.rerender(<Stepper value={30} disabled {...range} />);
  await fireEvent.press(screen.getByLabelText(MORE));
  await fireEvent.press(screen.getByLabelText(LESS));

  expect(onUpdate).not.toHaveBeenCalled();
});
