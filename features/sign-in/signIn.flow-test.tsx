/**
 * Flow: signing in, and the manhwa session that rides on it, against the
 * flow test server (`bun run e2e:flows:up`, then `bun run test:flows`).
 *
 * The app's own code runs whole: the login screen, `JellyfinProvider`, the
 * capability refresh and the manhwa exchange the tabs layout starts. Only
 * native code, storage and the keychain are doubles.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { CAPABILITIES_STORAGE_KEY } from "@/constants/Capabilities";
import {
  manhwaAccessAtom,
  manhwaFeatureAtom,
  manhwaSessionAtom,
  manhwaTabVisibleAtom,
} from "@/features/manhwa/session/state";
import { Login } from "@/features/sign-in/Login";
import { renderWithSession } from "@/test-utils/flows/app";
import { network } from "@/test-utils/flows/network";
import { flowServer, onServer } from "@/test-utils/flows/server";
import { appSessions } from "@/test-utils/flows/session";
import { clearMmkv } from "@/test-utils/mmkv";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";

jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);

const server = flowServer();
const accessState = () => store.get(manhwaAccessAtom).access.state;

const typeServerAndConnect = async (url: string) => {
  await fireEvent.changeText(screen.getByTestId("login-server-url"), url);
  await fireEvent.press(screen.getByTestId("login-connect"));
  return screen.findByPlaceholderText("login.username_placeholder");
};

const typeCredentialsAndSignIn = async (name: string, password: string) => {
  await fireEvent.changeText(
    screen.getByPlaceholderText("login.username_placeholder"),
    name,
  );
  await fireEvent.changeText(
    screen.getByPlaceholderText("login.password_placeholder"),
    password,
  );
  await fireEvent.press(screen.getByText("login.login_button"));
};

let signedIn: Awaited<ReturnType<typeof renderWithSession>> | undefined;

afterEach(async () => {
  // Every test leaves the server with no session of the app's device.
  if (signedIn && store.get(userAtom)) {
    // The startup token check is answered before the session ends.
    await network.idle();
    await act(() => signedIn?.jellyfin().logout());
  }
  signedIn = undefined;
  jest.restoreAllMocks();
  clearMmkv();
});

describe("signing in", () => {
  test("a password typed on the login screen signs in, and opens the manhwa session for a profile the server lets read", async () => {
    signedIn = await renderWithSession(<Login />);
    await typeServerAndConnect(server.url);
    await typeCredentialsAndSignIn(
      server.users.root.name,
      server.users.root.password,
    );

    await waitFor(() =>
      expect(store.get(userAtom)?.Id).toBe(server.users.root.id),
    );
    // The next cold start opens signed in, on the same server.
    expect(storage.getString("serverUrl")).toBe(server.url);
    expect(storage.getString("token")).toBe(store.get(apiAtom)?.accessToken);
    expect(await appSessions()).toHaveLength(1);

    // The tabs layout learns from the server that it offers manhwa, and the
    // exchange opens a reading session without a second sign-in.
    await waitFor(() => expect(store.get(manhwaFeatureAtom)).toBeDefined());
    await waitFor(() => expect(accessState()).toBe("ready"));
    expect(signedIn.shell.readTabVisible).toBe(true);
  });

  test("a wrong password is refused with a message, and nothing is signed in", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    signedIn = await renderWithSession(<Login />);
    await typeServerAndConnect(server.url);
    await typeCredentialsAndSignIn(server.users.root.name, "not-the-password");

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "login.connection_failed",
        "login.invalid_username_or_password",
      ),
    );
    expect(store.get(userAtom)).toBeNull();
    expect(storage.getString("token")).toBeUndefined();
    expect(await appSessions()).toHaveLength(0);
  });

  test("a profile the server does not let read gets no Read tab", async () => {
    signedIn = await renderWithSession();
    await act(() => signedIn?.jellyfin().setServer({ address: server.url }));
    await act(() =>
      signedIn
        ?.jellyfin()
        .login(server.users.viewer.name, server.users.viewer.password),
    );

    await waitFor(() => expect(accessState()).toBe("not_enabled"));
    expect(store.get(manhwaFeatureAtom)).toBeDefined();
    expect(signedIn.shell.readTabVisible).toBe(false);
  });

  test("a stock Jellyfin, with no capability document, gets video only", async () => {
    signedIn = await renderWithSession();
    await act(() =>
      signedIn?.jellyfin().setServer({ address: server.stockUrl }),
    );
    await act(() =>
      signedIn
        ?.jellyfin()
        .login(server.users.root.name, server.users.root.password),
    );

    await waitFor(() => expect(store.get(userAtom)?.Name).toBe("root"));
    // The capability answer is in once the probe settles; "none" offers nothing.
    await waitFor(() =>
      expect(
        Object.keys(
          JSON.parse(storage.getString(CAPABILITIES_STORAGE_KEY) ?? "{}"),
        ),
      ).toContain(server.stockUrl),
    );
    expect(store.get(manhwaFeatureAtom)).toBeUndefined();
    expect(signedIn.shell.readTabVisible).toBe(false);
  });
});

describe("signing out", () => {
  test("ends the session on the server and the manhwa session with it, and the next start is signed out", async () => {
    signedIn = await renderWithSession();
    await act(() => signedIn?.jellyfin().setServer({ address: server.url }));
    await act(() =>
      signedIn
        ?.jellyfin()
        .login(server.users.root.name, server.users.root.password),
    );
    await waitFor(() => expect(accessState()).toBe("ready"));

    await act(() => signedIn?.jellyfin().logout());

    expect(store.get(userAtom)).toBeNull();
    expect(store.get(apiAtom)?.accessToken ?? undefined).toBeUndefined();
    expect(storage.getString("token")).toBeUndefined();
    expect(store.get(manhwaSessionAtom)).toBeNull();
    expect(store.get(manhwaTabVisibleAtom)).toBe(false);
    // The server end is not awaited by sign-out; it lands shortly after.
    await onServer(async () => expect(await appSessions()).toHaveLength(0));
  });
});
