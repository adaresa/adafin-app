import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { OptionGroup } from "@/components/PlatformDropdown";
import { SubtitleToggles } from "./SubtitleToggles";

const mockUpdateSettings = jest.fn();
const mockSettings: Record<string, unknown> = { subtitleMode: "Default" };

jest.mock("./MediaContext", () => ({
  useMedia: () => ({
    settings: mockSettings,
    updateSettings: mockUpdateSettings,
    cultures: [],
    isReady: true,
  }),
}));
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ pluginSettings: undefined }),
}));
jest.mock("./SubtitlePreview", () => ({ SubtitlePreview: () => null }));
// The closed row under its title, then its choices.
jest.mock("@/components/PlatformDropdown", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    PlatformDropdown: ({
      groups,
      title,
      trigger,
    }: {
      groups: OptionGroup[];
      title: string;
      trigger: ReactNode;
    }) => (
      <View>
        <View testID={title}>{trigger}</View>
        {groups.flatMap((group) =>
          group.options.map((option) => (
            <Text
              key={option.label}
              testID={`${title}:choice`}
              onPress={"onPress" in option ? option.onPress : undefined}
            >
              {option.label}
            </Text>
          )),
        )}
      </View>
    ),
  };
});

const SIZE = "home.settings.subtitles.subtitle_size";
const sizes = () =>
  screen.getAllByTestId(`${SIZE}:choice`).map((row) => row.props.children);

beforeEach(() => mockUpdateSettings.mockClear());

test("offers the subtitle size by name", async () => {
  mockSettings.subtitleSize = 1;
  await render(<SubtitleToggles />);

  expect(sizes()).toEqual([
    "home.settings.subtitles.sizes.small",
    "home.settings.subtitles.sizes.medium",
    "home.settings.subtitles.sizes.large",
    "home.settings.subtitles.sizes.extra_large",
  ]);

  await fireEvent.press(
    screen.getByText("home.settings.subtitles.sizes.large"),
  );
  expect(mockUpdateSettings).toHaveBeenCalledWith({ subtitleSize: 1.3 });
});

// Set in the player or before the sizes had names: it must not be rounded away.
test("keeps a size between the named ones", async () => {
  mockSettings.subtitleSize = 1.2;
  await render(<SubtitleToggles />);

  expect(sizes()).toHaveLength(5);
  expect(sizes().at(-1)).toContain("home.settings.subtitles.sizes.custom");
  expect(mockUpdateSettings).not.toHaveBeenCalled();
});
