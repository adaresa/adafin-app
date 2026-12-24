import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PreviousServersList } from "./PreviousServersList";

const mockRemoveSavedServer = jest.fn(async (_serverUrl: string) => {});
const mockServers = ["https://one.example.com", "https://two.example.com"];
jest.mock("react-native-mmkv", () => ({
  ...jest.requireActual("@/test-utils/mmkvModule"),
  useMMKVString: () => [
    JSON.stringify(mockServers.map((address) => ({ address, accounts: [] }))),
    () => {},
  ],
}));
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ removeSavedServer: mockRemoveSavedServer }),
}));
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ showModal: () => {}, hideModal: () => {} }),
}));
jest.mock("@/features/sign-in/useSavedAccountPrompts", () => ({
  useSavedAccountPrompts: () => ({ signIn: () => {}, busy: null }),
}));
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("./AccountsSheet", () => ({ AccountsSheet: () => null }));
jest.mock("../features/settings/CustomHeaderSheet", () => ({
  CustomHeaderSheet: () => null,
}));

// Emptying the list alone would leave every sign-in in the keychain.
test("clearing the list removes each server with its sign-ins", async () => {
  await render(<PreviousServersList onServerSelect={() => {}} />);

  await act(async () => {
    await fireEvent.press(screen.getByText("server.clear_button"));
  });

  expect(mockRemoveSavedServer.mock.calls).toEqual(
    mockServers.map((address) => [address]),
  );
});

test("a server that cannot be removed does not keep the others", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockRemoveSavedServer.mockClear();
  mockRemoveSavedServer.mockRejectedValueOnce(new Error("keychain"));
  await render(<PreviousServersList onServerSelect={() => {}} />);

  await act(async () => {
    await fireEvent.press(screen.getByText("server.clear_button"));
  });

  expect(mockRemoveSavedServer).toHaveBeenCalledTimes(2);
});
