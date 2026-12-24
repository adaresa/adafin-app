import { fireEvent, render, screen } from "@testing-library/react-native";
import { appRouter } from "@/test-utils/stubModules";
import PersonPoster from "./PersonPoster";

let mockTab = "(more)";

jest.mock("@/hooks/useTabGroup", () => ({ useTabGroup: () => mockTab }));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: { imageProxy: (p: string) => `proxy:${p}` } }),
}));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

beforeEach(() => {
  mockTab = "(more)";
});

describe("PersonPoster", () => {
  test("renders inside (more) and navigates within it", async () => {
    await render(<PersonPoster id='42' name='Ada Actor' />);

    await fireEvent.press(screen.getByLabelText("Ada Actor"));

    expect(appRouter.push).toHaveBeenCalledWith(
      "/(auth)/(tabs)/(more)/seerr/person/42",
    );
  });

  // The TV settings tab never mounts the Seerr routes: a link there opened
  // nothing, so the poster does not render at all.
  test("renders nothing in (tv-settings)", async () => {
    mockTab = "(tv-settings)";
    await render(<PersonPoster id='42' name='Ada Actor' />);

    expect(screen.queryByLabelText("Ada Actor")).toBeNull();
  });
});
