// Before a server is picked: the people saved on the phone, and the address.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, BackHandler } from "react-native";
import { clearMmkv } from "@/test-utils/mmkv";
import { stubReactNative } from "@/test-utils/reactNative";
import {
  checkJellyfinServer,
  HttpNotTriedError,
  ServerTooOldError,
} from "@/utils/jellyfin/checkServer";
import { storage } from "@/utils/mmkv";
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
  HttpNotTriedError: class extends Error {},
  ServerTooOldError: class extends Error {},
}));

const SERVER = "https://media.example.com";
const WHO = "login.whos_watching";
const ADDRESS = "login-server-url";
const UNREACHABLE = "login.could_not_connect_to_server";
const checkServer = jest.mocked(checkJellyfinServer);

const saveAccounts = (...names: string[]) =>
  storage.set(
    "previousServers",
    JSON.stringify([
      {
        address: SERVER,
        name: "Media",
        accounts: names.map((username) => ({
          userId: `id-${username}`,
          username,
          securityType: "none",
          savedAt: 1,
        })),
      },
    ]),
  );

const connectTo = async (address: string) => {
  await fireEvent.changeText(screen.getByTestId(ADDRESS), address);
  await act(async () => {
    await fireEvent.press(screen.getByTestId("login-connect"));
  });
};

beforeEach(() => {
  clearMmkv();
  jest.clearAllMocks();
});

test("asks a new phone for the address, with nobody to pick", async () => {
  await render(<Login />);

  expect(screen.getByTestId(ADDRESS)).toBeTruthy();
  expect(screen.queryByText(WHO)).toBeNull();
  expect(screen.queryByTestId("sign-in-back")).toBeNull();
});

test("says how to use http when it was left out to protect the headers", async () => {
  checkServer.mockRejectedValueOnce(new HttpNotTriedError());
  await render(<Login />);

  await connectTo("media.example.com");

  expect(screen.getByText("login.https_answered_http_not_tried")).toBeTruthy();
  expect(mockJellyfin.setServer).not.toHaveBeenCalled();
});

test("signs a saved person in with one tap", async () => {
  saveAccounts("ada", "bob");
  await render(<Login />);
  expect(screen.getByText(WHO)).toBeTruthy();

  await act(async () => {
    await fireEvent.press(screen.getByText("bob"));
  });

  expect(mockJellyfin.loginWithSavedCredential).toHaveBeenCalledWith(
    SERVER,
    "id-bob",
  );
});

test("adding an account goes to the log-in page of the one saved server", async () => {
  saveAccounts("ada");
  await render(<Login />);

  await act(async () => {
    await fireEvent.press(screen.getByText("server.add_account"));
  });

  expect(mockJellyfin.setServer).toHaveBeenCalledWith({ address: SERVER });
});

test("another server is one tap from the saved people, and so is the way back", async () => {
  saveAccounts("ada");
  await render(<Login />);

  await fireEvent.press(screen.getByText("login.use_another_server"));
  expect(screen.getByTestId(ADDRESS)).toBeTruthy();

  await fireEvent.press(screen.getByTestId("sign-in-back"));
  expect(screen.getByText(WHO)).toBeTruthy();
});

test("says under the address that the server did not answer, until it is edited", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  checkServer.mockResolvedValue(undefined as never);
  await render(<Login />);

  await connectTo("nowhere.example.com");
  expect(screen.getByText(UNREACHABLE)).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByTestId(ADDRESS), "somewhere");
  expect(screen.queryByText(UNREACHABLE)).toBeNull();
  alert.mockRestore();
});

test("keeps the server's own name with its address", async () => {
  checkServer.mockResolvedValue({ url: SERVER, name: "Media" } as never);
  await render(<Login />);

  await connectTo("media.example.com");

  expect(mockJellyfin.setServer).toHaveBeenCalledWith({
    address: SERVER,
    name: "Media",
  });
});

test("tells an old server from one that does not answer", async () => {
  checkServer.mockRejectedValue(
    new (ServerTooOldError as unknown as new () => Error)(),
  );
  await render(<Login />);

  await connectTo("old.example.com");

  expect(screen.getByText("login.server_too_old")).toBeTruthy();
});

test("Android's back returns to the saved people instead of leaving the app", async () => {
  stubReactNative({ OS: "android" });
  let back: (() => boolean | null | undefined) | undefined;
  const listen = jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, handler) => {
      back = handler as () => boolean;
      return { remove: () => {} };
    });
  saveAccounts("ada");
  await render(<Login />);
  await fireEvent.press(screen.getByText("login.use_another_server"));

  await act(async () => {
    expect(back?.()).toBe(true);
  });

  expect(screen.getByText(WHO)).toBeTruthy();
  listen.mockRestore();
  stubReactNative();
});

test("a provider that renders again does not put the page's back over an open sheet's", async () => {
  stubReactNative({ OS: "android" });
  const listen = jest
    .spyOn(BackHandler, "addEventListener")
    .mockReturnValue({ remove: () => {} });
  saveAccounts("ada");
  const view = await render(<Login />);
  await fireEvent.press(screen.getByText("login.use_another_server"));
  const pageBack = () =>
    listen.mock.calls.filter(([event]) => event === "hardwareBackPress").length;
  const before = pageBack();
  expect(before).toBeGreaterThan(0);

  await view.rerender(<Login />);

  expect(pageBack()).toBe(before);
  listen.mockRestore();
  stubReactNative();
});
