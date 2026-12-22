import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton, Platform } from "react-native";
import { type MediaRequest, MediaType } from "@/features/seerr/types";
import { CancelRequest } from "./CancelRequest";

const mockDelete = jest.fn();
const mockRefresh = jest.fn();
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: { deleteRequest: mockDelete },
    refreshAfterRequest: mockRefresh,
  }),
}));

const mockActionSheet = jest.fn();
jest.mock("@/hooks/useActionSheet", () => ({
  useActionSheet: () => ({ showActionSheetWithOptions: mockActionSheet }),
}));

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const REQUESTS = [{ id: 4 }, { id: 5 }] as MediaRequest[];

/** Taps Cancel request, then the prompt's button of that style. */
const answer = async (style: AlertButton["style"]) => {
  await render(
    <CancelRequest
      title='A Show'
      mediaType={MediaType.TV}
      tmdbId={99}
      requests={REQUESTS}
    />,
  );
  await fireEvent.press(screen.getByText("adafin.search.cancel_request"));
  const buttons = alert.mock.calls[0][2] as AlertButton[];
  await act(async () =>
    buttons.find((button) => button.style === style)?.onPress?.(),
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDelete.mockResolvedValue(undefined);
  mockRefresh.mockResolvedValue(undefined);
});

describe("Cancel request", () => {
  test("deletes nothing until confirmed", async () => {
    await answer("cancel");

    expect(mockDelete).not.toHaveBeenCalled();
  });

  test("takes every waiting request back and refreshes the title", async () => {
    await answer("destructive");

    expect(mockDelete.mock.calls).toEqual([[4], [5]]);
    expect(mockRefresh).toHaveBeenCalledWith({ mediaType: "tv", mediaId: 99 });
  });

  test("asks in the app's own sheet on Android", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android");
    await render(
      <CancelRequest
        title='A Show'
        mediaType={MediaType.TV}
        tmdbId={99}
        requests={REQUESTS}
      />,
    );
    await fireEvent.press(screen.getByText("adafin.search.cancel_request"));
    expect(alert).not.toHaveBeenCalled();
    const [sheet, choose] = mockActionSheet.mock.calls[0];

    await act(async () => choose(sheet.cancelButtonIndex));
    expect(mockDelete).not.toHaveBeenCalled();
    await act(async () => choose(sheet.destructiveButtonIndex));
    expect(mockDelete.mock.calls).toEqual([[4], [5]]);
    os.restore();
  });

  test("a request already gone counts as cancelled", async () => {
    mockDelete.mockRejectedValueOnce({ response: { status: 404 } });
    await answer("destructive");

    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("adafin.search.cancel_failed")).toBeNull();
  });

  test("says so when the server refuses, and shows where it stands now", async () => {
    mockDelete.mockRejectedValueOnce({
      response: { status: 401, data: { message: "No permission" } },
    });
    await answer("destructive");

    expect(screen.getByText("adafin.search.cancel_refused")).toBeTruthy();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  test("offers another try when the server can't be reached", async () => {
    mockDelete.mockRejectedValueOnce(new Error("Network Error"));
    await answer("destructive");

    expect(screen.getByText("adafin.search.cancel_failed")).toBeTruthy();
    expect(screen.getByText("adafin.search.cancel_request")).toBeTruthy();
  });
});
