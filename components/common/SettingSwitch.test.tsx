import { fireEvent, render, screen } from "@testing-library/react-native";
import { stubReactNative } from "@/test-utils/reactNative";
import { SettingSwitch } from "./SettingSwitch";

beforeEach(() => stubReactNative({ OS: "android" }));
afterEach(() => stubReactNative());

test("Android's switch says its state and asks for the other one", async () => {
  const onValueChange = jest.fn();
  await render(
    <SettingSwitch
      value
      onValueChange={onValueChange}
      accessibilityLabel='Auto-play'
    />,
  );
  const control = screen.getByRole("switch", { name: "Auto-play" });
  expect(control.props.accessibilityState).toMatchObject({ checked: true });

  await fireEvent.press(control);

  expect(onValueChange).toHaveBeenCalledWith(false);
});

test("a locked switch on Android does nothing", async () => {
  const onValueChange = jest.fn();
  await render(<SettingSwitch disabled onValueChange={onValueChange} />);

  await fireEvent.press(screen.getByRole("switch"));

  expect(onValueChange).not.toHaveBeenCalled();
});
