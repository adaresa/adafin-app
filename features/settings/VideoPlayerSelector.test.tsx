import { render } from "@testing-library/react-native";
import i18n from "i18next";
import type { ReactNode } from "react";
import { initReactI18next } from "react-i18next";
import en from "@/translations/en.json";
import { VideoPlayerSelector } from "./VideoPlayerSelector";

let mockLabels: string[] = [];

jest.mock("react-i18next", () =>
  jest.requireActual("@/test-utils/realI18next"),
);
jest.mock("@/components/PlatformDropdown", () => ({
  PlatformDropdown: ({
    groups,
    trigger,
  }: {
    groups: { options: { label: string }[] }[];
    trigger: ReactNode;
  }) => {
    mockLabels = groups[0].options.map(({ label }) => label);
    return trigger;
  },
}));
jest.mock("@/utils/atoms/settings", () => ({
  VideoPlayer: jest.requireActual("@/utils/atoms/videoPlayer").VideoPlayer,
  getActiveVideoPlayer: () => 2,
  isNativePlayerSupported: true,
  useSettings: () => ({ settings: {}, updateSettings: jest.fn() }),
}));

beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: "en",
    resources: { en: { translation: en } },
  });
});

test("offers the native player, the default there, and the classic one", async () => {
  await render(<VideoPlayerSelector />);
  expect(mockLabels).toEqual(["Native (recommended)", "Classic"]);
});
