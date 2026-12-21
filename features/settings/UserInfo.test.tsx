import { render, screen } from "@testing-library/react-native";
import { UserInfo } from "./UserInfo";

jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return {
    apiAtom: atom({
      basePath: "https://media.example.com",
      accessToken: "secret-token",
    }),
    userAtom: atom({ Name: "Sam" }),
  };
});
jest.mock("@/utils/version", () => ({
  getVersionInfo: () => ({ display: "1.2.3" }),
}));

// The page is what a screenshot for support shows.
test("shows who is signed in and where, never the access token", async () => {
  await render(<UserInfo />);

  expect(screen.getByText("Sam")).toBeTruthy();
  expect(screen.getByText("https://media.example.com")).toBeTruthy();
  expect(screen.getByText("1.2.3")).toBeTruthy();
  expect(screen.queryByText("secret-token")).toBeNull();
});
