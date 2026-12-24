// In a browser, on the page a server serves: it is that server, never another.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { clearMmkv } from "@/test-utils/mmkv";
import { checkJellyfinServer } from "@/utils/jellyfin/checkServer";
import { Login } from "./Login";

const mockJellyfin = {
  setServer: jest.fn(async () => {}),
  login: jest.fn(),
  removeServer: jest.fn() as jest.Mock,
  stopQuickConnectPolling: jest.fn(),
  quickConnectStatus: "idle",
  loginWithSavedCredential: jest.fn(async () => {}),
  loginWithPassword: jest.fn(async () => {}),
};
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return {
    apiAtom: atom(null),
    userAtom: atom(null),
    pendingAccountSaveAtom: atom(null),
    // The provider makes its functions anew on every render.
    useJellyfin: () => ({
      ...mockJellyfin,
      removeServer: () => mockJellyfin.removeServer(),
    }),
  };
});
jest.mock("@/components/JellyfinServerDiscovery", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/PreviousServersList", () => ({
  PreviousServersList: () => null,
}));
jest.mock("@/components/PINEntryModal", () => ({ PINEntryModal: () => null }));
jest.mock("@/components/PasswordEntryModal", () => ({
  PasswordEntryModal: () => null,
}));
jest.mock("@/features/sign-in/QuickConnectCodeModal", () => ({
  QuickConnectCodeModal: () => null,
}));
jest.mock("@/features/settings/CustomHeaderSheet", () => ({
  CustomHeaderSheet: () => null,
}));
jest.mock("@/providers/GlobalModalProvider", () => ({
  useGlobalModal: () => ({ showModal: () => {}, hideModal: () => {} }),
}));
jest.mock("@/utils/jellyfin/checkServer", () => ({
  checkJellyfinServer: jest.fn(),
  ServerTooOldError: class extends Error {},
}));

jest.mock("@/utils/jellyfin/ownServer", () => ({
  OWN_SERVER: "https://media.example.com",
}));

const checkServer = jest.mocked(checkJellyfinServer);

beforeEach(() => {
  clearMmkv();
  jest.clearAllMocks();
});

test("connects by itself, without asking for an address", async () => {
  checkServer.mockResolvedValue({
    url: "https://media.example.com",
    name: "Media",
  });
  await render(<Login />);

  expect(screen.queryByTestId("login-server-url")).toBeNull();
  expect(mockJellyfin.setServer).toHaveBeenCalledWith({
    address: "https://media.example.com",
    name: "Media",
  });
});

test("offers another try when the server does not answer", async () => {
  checkServer.mockResolvedValue(undefined);
  await render(<Login />);
  expect(screen.getByText("login.own_server_unreachable")).toBeTruthy();

  await act(async () => {
    await fireEvent.press(screen.getByText("player.try_again"));
  });

  expect(checkServer).toHaveBeenCalledTimes(2);
  expect(screen.queryByTestId("login-server-url")).toBeNull();
});
