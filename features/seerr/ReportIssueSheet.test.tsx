import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ReportIssueSheet } from "./ReportIssueSheet";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@gorhom/bottom-sheet", () => ({
  BottomSheetTextInput: jest.requireActual("react-native").TextInput,
}));
jest.mock("@/components/common/SheetModal", () => ({
  SheetModal: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/common/SheetContent", () => ({
  SheetView: ({ children }: { children: ReactNode }) => children,
}));
const mockSubmit = jest.fn();
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: { submitIssue: mockSubmit } }),
}));

const close = jest.fn();
const show = () =>
  render(
    <ReportIssueSheet
      sheetRef={{ current: { close } as unknown as BottomSheetModal }}
      title='A Film'
      mediaId={44}
    />,
  );
const fill = async () => {
  await fireEvent.press(screen.getByLabelText("Subtitle"));
  await fireEvent.changeText(
    screen.getByLabelText("seerr.issue_details"),
    "They are late",
  );
  await fireEvent.press(screen.getByLabelText("seerr.submit_button"));
};

beforeEach(() => jest.clearAllMocks());

test("sends the kind and the words, then closes", async () => {
  mockSubmit.mockResolvedValue({});
  await show();
  expect(
    screen.getByLabelText("seerr.submit_button").props.accessibilityState
      .disabled,
  ).toBe(true);

  await fill();
  expect(mockSubmit).toHaveBeenCalledWith(44, 3, "They are late");
  expect(close).toHaveBeenCalled();
});

test("sends the words alone as something else", async () => {
  mockSubmit.mockResolvedValue({});
  await show();
  await fireEvent.changeText(
    screen.getByLabelText("seerr.issue_details"),
    "It stops halfway",
  );
  await fireEvent.press(screen.getByLabelText("seerr.submit_button"));
  expect(mockSubmit).toHaveBeenCalledWith(44, 4, "It stops halfway");
});

test("stays open and says so when the report did not go", async () => {
  mockSubmit.mockRejectedValue(new Error("offline"));
  await show();
  await fill();
  expect(screen.getByText("seerr.issue_send_failed")).toBeTruthy();
  expect(close).not.toHaveBeenCalled();
});
