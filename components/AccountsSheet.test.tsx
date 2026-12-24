import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";
import type { SavedServer } from "@/utils/secureCredentials";
import { AccountsSheet } from "./AccountsSheet";

jest.mock("./KeyboardSheet", () => ({
  KeyboardSheet: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

const mockRemoveSavedCredential = jest.fn(async () => {});
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ removeSavedCredential: mockRemoveSavedCredential }),
}));

const server: SavedServer = {
  address: "https://media.example.com",
  name: "Media",
  accounts: [
    { userId: "1", username: "ada", securityType: "none", savedAt: 1 },
  ],
};

test("a screen reader can remove an account without swiping", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const onAccountSelect = jest.fn();
  await render(
    <AccountsSheet
      open
      setOpen={() => {}}
      server={server}
      onAccountSelect={onAccountSelect}
      onAddAccount={() => {}}
    />,
  );
  const row = screen.getByRole("button", { name: /ada/ });
  expect(row.props.accessibilityActions).toEqual([
    { name: "delete", label: "server.remove_saved_login" },
  ]);

  await fireEvent(row, "accessibilityAction", {
    nativeEvent: { actionName: "delete" },
  });

  expect(alert.mock.calls[0][0]).toBe("server.remove_saved_login");
  expect(onAccountSelect).not.toHaveBeenCalled();
  alert.mockRestore();
});
