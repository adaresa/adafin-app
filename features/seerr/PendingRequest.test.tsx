import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PendingRequest } from "./PendingRequest";
import type { MediaRequest } from "./types";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
const mockApprove = jest.fn();
const mockDecline = jest.fn();
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: { approveRequest: mockApprove, declineRequest: mockDecline },
  }),
}));

const request = { id: 5, requestedBy: { displayName: "Sam" } } as MediaRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockApprove.mockResolvedValue({});
  mockDecline.mockResolvedValue({});
});

test("approves or declines someone's request, then has the page read again", async () => {
  const onAnswered = jest.fn().mockResolvedValue(undefined);
  await render(<PendingRequest request={request} onAnswered={onAnswered} />);

  await fireEvent.press(screen.getByLabelText("seerr.approve"));
  expect(mockApprove).toHaveBeenCalledWith(5);
  await fireEvent.press(screen.getByLabelText("seerr.decline"));
  expect(mockDecline).toHaveBeenCalledWith(5);
  expect(onAnswered).toHaveBeenCalledTimes(2);
});

test("a refusal leaves the request where it was", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockApprove.mockRejectedValue(new Error("no"));
  const onAnswered = jest.fn().mockResolvedValue(undefined);
  await render(<PendingRequest request={request} onAnswered={onAnswered} />);

  await fireEvent.press(screen.getByLabelText("seerr.approve"));
  expect(onAnswered).not.toHaveBeenCalled();
});

test("takes no second answer until the page has read the first", async () => {
  let read = () => {};
  const onAnswered = () =>
    new Promise<void>((resolve) => {
      read = resolve;
    });
  await render(<PendingRequest request={request} onAnswered={onAnswered} />);

  await fireEvent.press(screen.getByLabelText("seerr.approve"));
  await fireEvent.press(screen.getByLabelText("seerr.decline"));
  expect(mockDecline).not.toHaveBeenCalled();

  await act(async () => read());
  await fireEvent.press(screen.getByLabelText("seerr.decline"));
  expect(mockDecline).toHaveBeenCalledWith(5);
});
