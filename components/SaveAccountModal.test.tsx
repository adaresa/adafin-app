import { fireEvent, render, screen } from "@testing-library/react-native";
import { SaveAccountModal } from "./SaveAccountModal";

jest.mock("./KeyboardSheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    KeyboardSheet: ({
      title,
      children,
    }: {
      title: string;
      children: React.ReactNode;
    }) => (
      <>
        <Text>{title}</Text>
        {children}
      </>
    ),
  };
});
jest.mock("@gorhom/bottom-sheet", () => ({
  BottomSheetTextInput: require("react-native").TextInput,
}));

const choices = () => screen.queryAllByRole("radio");

test("choosing a PIN is a step of its own, with a way back", async () => {
  const onSave = jest.fn();
  await render(
    <SaveAccountModal
      visible
      onClose={() => {}}
      onSave={onSave}
      username='ada'
    />,
  );
  expect(choices()).toHaveLength(3);

  await fireEvent.press(screen.getByText("save_account.pin_code"));
  // Next to the choices, Save would be under a small phone's keyboard.
  expect(choices()).toHaveLength(0);
  expect(screen.getByText("pin.choose_pin")).toBeTruthy();

  await fireEvent.press(screen.getByText("save_account.other_protection"));
  expect(choices()).toHaveLength(3);

  await fireEvent.press(screen.getByText("save_account.pin_code"));
  await fireEvent.changeText(screen.getByLabelText("pin.choose_pin"), "12");
  await fireEvent.press(screen.getByText("save_account.save_button"));
  expect(onSave).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("pin.choose_pin"), "1234");
  await fireEvent.press(screen.getByText("save_account.save_button"));
  expect(onSave).toHaveBeenCalledWith("pin", "1234");
});
