import { fireEvent, render, screen } from "@testing-library/react-native";
import AdvancedSettings from "@/app/(auth)/(account)/settings/advanced/page";

jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);

const mockUpdateSettings = jest.fn();
// The other sections of the screen have nothing to do with the switch.
jest.mock("@/features/settings/StorageSettings", () => ({
  StorageSettings: () => null,
}));
jest.mock("@/features/settings/UserInfo", () => ({ UserInfo: () => null }));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: true }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: { syncPlayIgnoreWait: false },
    updateSettings: mockUpdateSettings,
  }),
}));

describe("Advanced settings, SyncPlay", () => {
  // The row's title is a sibling of the switch, not its name: a screen
  // reader would announce a bare switch.
  test("the switch is named after its setting", async () => {
    await render(<AdvancedSettings />);

    await fireEvent(
      screen.getByLabelText("syncplay.ignore_wait"),
      "valueChange",
      true,
    );
    expect(mockUpdateSettings).toHaveBeenCalledWith({
      syncPlayIgnoreWait: true,
    });
  });
});
