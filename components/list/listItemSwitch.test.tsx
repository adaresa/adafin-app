import { fireEvent, render, screen } from "@testing-library/react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { stubReactNative } from "@/test-utils/reactNative";
import { ListItem } from "./ListItem";

afterEach(() => stubReactNative());

const renderRow = async (locked = false) => {
  const onValueChange = jest.fn();
  await render(
    <ListItem title='Hide volume slider' disabled={locked}>
      <SettingSwitch value={false} onValueChange={onValueChange} />
    </ListItem>,
  );
  await fireEvent.press(screen.getByText("Hide volume slider"));
  return onValueChange;
};

test("a tap on the row's words flips its switch on Android", async () => {
  stubReactNative({ OS: "android" });
  expect(await renderRow()).toHaveBeenCalledWith(true);
});

test("a locked row's words do nothing", async () => {
  stubReactNative({ OS: "android" });
  expect(await renderRow(true)).not.toHaveBeenCalled();
});

test("on an iPhone only the switch itself reacts", async () => {
  stubReactNative({ OS: "ios" });
  expect(await renderRow()).not.toHaveBeenCalled();
});
