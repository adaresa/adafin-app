import type { UserDto } from "@jellyfin/sdk/lib/generated-client/models";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import AdvancedSettings from "@/app/(auth)/(account)/settings/advanced/page";
import { userAtom } from "@/utils/atoms/api";

jest.mock(
  "expo-router/react-navigation",
  () => jest.requireActual("@/test-utils/expoRouter").reactNavigationModule,
);
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);

const mockUpdateSettings = jest.fn();
// The other sections of the screen have nothing to do with the switch.
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: true }),
}));
jest.mock("@/utils/atoms/api", () => ({
  userAtom: jest.requireActual("jotai").atom(null),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({
    settings: { syncPlayIgnoreWait: false },
    updateSettings: mockUpdateSettings,
  }),
}));

describe("Advanced settings", () => {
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

  test("technical details are one switch", async () => {
    await render(<AdvancedSettings />);
    await fireEvent(
      screen.getByLabelText("home.settings.advanced.technical_details"),
      "valueChange",
      true,
    );
    expect(mockUpdateSettings).toHaveBeenCalledWith({
      showTechnicalDetails: true,
    });
  });

  test.each([
    [false, 0],
    [true, 1],
  ])(
    "who else is watching is listed for an administrator: %s",
    async (IsAdministrator, listed) => {
      const store = createStore();
      store.set(userAtom, { Policy: { IsAdministrator } } as UserDto);
      await render(
        <Provider store={store}>
          <AdvancedSettings />
        </Provider>,
      );
      expect(screen.queryAllByText("home.sessions.title")).toHaveLength(listed);
    },
  );
});
