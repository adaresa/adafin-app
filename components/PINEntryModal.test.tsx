import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { verifyAccountPIN } from "@/utils/secureCredentials";
import { PINEntryModal } from "./PINEntryModal";

jest.mock("./KeyboardSheet", () => ({
  KeyboardSheet: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@gorhom/bottom-sheet", () => ({
  BottomSheetTextInput: require("react-native").TextInput,
}));
jest.mock("@/utils/secureCredentials", () => ({ verifyAccountPIN: jest.fn() }));

const field = () => screen.getByLabelText("pin.enter_pin");

test("after a wrong PIN the same field takes the right one", async () => {
  let answer: (valid: boolean) => void = () => {};
  jest.mocked(verifyAccountPIN).mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  const onSuccess = jest.fn();
  await render(
    <PINEntryModal
      visible
      onClose={() => {}}
      onSuccess={onSuccess}
      serverUrl='https://media.example.com'
      userId='1'
      username='ada'
    />,
  );

  await fireEvent.changeText(field(), "0000");
  // Android takes the focus, and the keyboard, from a field that isn't editable.
  expect(field().props.editable).not.toBe(false);
  // What is typed before the answer does not start a second check.
  await fireEvent.changeText(field(), "1111");
  expect(verifyAccountPIN).toHaveBeenCalledTimes(1);
  await act(async () => answer(false));
  expect(screen.getByText("pin.invalid_pin")).toBeTruthy();

  await fireEvent.changeText(field(), "1234");
  await act(async () => answer(true));

  expect(onSuccess).toHaveBeenCalledTimes(1);
});
