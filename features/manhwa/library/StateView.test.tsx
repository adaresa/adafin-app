import { render, screen } from "@testing-library/react-native";
import { AccessStateView } from "./StateView";

let mockConnected: boolean | null = true;
jest.mock("@react-native-community/netinfo", () => ({
  useNetInfo: () => ({ isConnected: mockConnected }),
}));

const open = () =>
  render(
    <AccessStateView access={{ state: "unavailable" }} onRetry={jest.fn()} />,
  );

test("a service that does not answer is the server's trouble", async () => {
  mockConnected = true;
  await open();
  expect(screen.getByText("adafin.manhwa.unavailable_title")).toBeTruthy();
});

test("without a connection it says so, not that the server is down", async () => {
  mockConnected = false;
  await open();
  expect(screen.getByText("adafin.home.offline_title")).toBeTruthy();
  expect(screen.queryByText("adafin.manhwa.unavailable_title")).toBeNull();
});
