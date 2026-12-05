import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { ProfilesRow, profilesOf } from "./ProfilesRow";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockLogin = jest.fn();
let mockServers: unknown[] = [];

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush, dismissTo: mockDismissTo }),
}));
jest.mock("@/providers/JellyfinProvider", () => ({
  useJellyfin: () => ({ loginWithSavedCredential: mockLogin }),
}));
jest.mock("@/utils/secureCredentials", () => ({
  getPreviousServers: () => mockServers,
}));

const SERVER = "https://media.example.com";
const account = (userId: string, username: string, securityType = "none") => ({
  userId,
  username,
  securityType,
  savedAt: 0,
});

const store = getDefaultStore();

beforeEach(() => {
  jest.clearAllMocks();
  mockLogin.mockResolvedValue(undefined);
  mockServers = [
    {
      address: SERVER,
      accounts: [
        account("u2", "Jo"),
        account("u1", "Mira"),
        account("u3", "Kid", "pin"),
      ],
    },
    { address: "https://other.example.com", accounts: [account("x", "X")] },
  ];
  store.set(apiAtom, { basePath: SERVER } as never);
  store.set(userAtom, { Id: "u1", Name: "Mira" } as never);
});

describe("The profiles row", () => {
  test("lists this server's saved accounts, the signed-in one first", () => {
    expect(profilesOf(SERVER, "u1").map((a) => a.username)).toEqual([
      "Mira",
      "Jo",
      "Kid",
    ]);
  });

  test("is not drawn for a server with one saved account", async () => {
    mockServers = [{ address: SERVER, accounts: [account("u1", "Mira")] }];
    await render(<ProfilesRow />);
    expect(screen.queryByText("Mira")).toBeNull();
  });

  test("signs in to an account without a PIN at once and goes Home", async () => {
    await render(<ProfilesRow />);
    fireEvent.press(screen.getByText("Jo"));
    expect(mockLogin).toHaveBeenCalledWith(SERVER, "u2");
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalled());
    expect(mockDismissTo).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");
  });

  test("sends an account with a PIN to Switch user, which asks for it", async () => {
    await render(<ProfilesRow />);
    fireEvent.press(screen.getByText("Kid"));
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith("/switch-account");
  });

  test("the signed-in account does nothing", async () => {
    await render(<ProfilesRow />);
    fireEvent.press(screen.getByText("Mira"));
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
