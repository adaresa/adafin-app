import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { clearMmkv } from "@/test-utils/mmkv";
import { addServerToList } from "@/utils/secureCredentials";
import { PreviousServersList } from "./PreviousServersList";

const mockRemoveSavedServer = jest.fn(async (_serverUrl: string) => {});
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ removeSavedServer: mockRemoveSavedServer }),
}));
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ showModal: () => {}, hideModal: () => {} }),
}));
jest.mock("@/features/sign-in/useSavedAccountPrompts", () => ({
  useSavedAccountPrompts: () => ({ signIn: () => {}, busy: null }),
}));
jest.mock("./AccountsSheet", () => ({ AccountsSheet: () => null }));
jest.mock("../features/settings/CustomHeaderSheet", () => ({
  CustomHeaderSheet: () => null,
}));

// Emptying the list alone would leave every sign-in in the keychain.
test("clearing the list removes each server with its sign-ins", async () => {
  clearMmkv();
  addServerToList("https://one.example.com");
  addServerToList("https://two.example.com");
  await render(<PreviousServersList onServerSelect={() => {}} />);

  await act(async () => {
    await fireEvent.press(screen.getByText("server.clear_button"));
  });

  expect(mockRemoveSavedServer.mock.calls).toEqual([
    ["https://one.example.com"],
    ["https://two.example.com"],
  ]);
});
