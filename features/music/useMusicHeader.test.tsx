import { renderHook } from "@testing-library/react-native";
import { useMusicHeader } from "./useMusicHeader";

const mockSetOptions = jest.fn();
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
}));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock("@/components/Chromecast", () => ({ Chromecast: () => null }));
jest.mock("@/components/common/HeaderButton", () => ({
  HeaderButton: () => null,
  HeaderButtonGroup: () => null,
}));
jest.mock("@/components/common/HeaderIcon", () => ({ HeaderIcon: () => null }));
jest.mock("@/features/casting/useCastOffered", () => ({
  useCastOffered: () => false,
}));

const headerTitle = () => mockSetOptions.mock.lastCall[0].headerTitle;

// An album opened for the first time never showed its name in the bar on iPhone.
test("the bar gets its title view once the name is known", async () => {
  const { rerender } = await renderHook(
    ({ name }: { name?: string }) => useMusicHeader(name),
    { initialProps: {} },
  );
  expect(headerTitle()).toBe("");

  await rerender({ name: "Northern Lights" });
  expect(headerTitle()().props.title).toBe("Northern Lights");
});
