import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { TVPasswordEntry } from "./TVPasswordEntry";

// The buttons' focus animation reaches the session through the screensaver's timer.
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ body: 20, callout: 20, title: 30 }),
}));

const field = () => screen.getByPlaceholderText("login.password_placeholder");

test("says so when the password is wrong, and takes another", async () => {
  const onSubmit = jest
    .fn<Promise<void>, [string]>()
    .mockRejectedValueOnce(new Error("401"))
    .mockResolvedValueOnce();
  await render(<TVPasswordEntry onSubmit={onSubmit} />);

  await fireEvent.press(screen.getByText("login.login_button"));
  expect(screen.getByText("password.enter_password")).toBeTruthy();
  expect(onSubmit).not.toHaveBeenCalled();

  await fireEvent.changeText(field(), "wrong");
  await fireEvent.press(screen.getByText("login.login_button"));
  expect(screen.getByText("password.invalid_password")).toBeTruthy();

  await fireEvent.changeText(field(), "right");
  expect(screen.queryByText("password.invalid_password")).toBeNull();
  await fireEvent.press(screen.getByText("login.login_button"));
  expect(onSubmit).toHaveBeenLastCalledWith("right");
});

// The keyboard's Done and the button can both fire in one batch.
test("submits once, and the button keeps the focus meanwhile", async () => {
  const login = Promise.withResolvers<void>();
  const onSubmit = jest.fn(() => login.promise);
  await render(<TVPasswordEntry onSubmit={onSubmit} />);
  await fireEvent.changeText(field(), "secret");
  await act(async () => {
    field().props.onSubmitEditing();
    field().props.onSubmitEditing();
  });
  const button = screen.getByRole("button", { name: "login.login_button" });
  await fireEvent.press(button);
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(button.props.accessibilityState).toEqual(
    expect.objectContaining({ busy: true }),
  );
  expect(button.props.focusable).toBe(true);
  await act(async () => login.resolve());
});
