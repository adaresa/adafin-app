import { clearMmkv } from "@/test-utils/mmkv";
import { stubReactNative } from "@/test-utils/reactNative";

stubReactNative({ OS: "android", isTV: true });

const { loadSettings, saveSettings } =
  require("./settingsStorage") as typeof import("./settingsStorage");
const { defaultValues } =
  require("./settingsSchema") as typeof import("./settingsSchema");

beforeEach(clearMmkv);

// A TV app from before saved "off" with every other setting, without being asked.
test("matching the frame rate turns on once, and off stays off after that", () => {
  saveSettings({ ...defaultValues, matchRefreshRate: false });
  expect(loadSettings().matchRefreshRate).toBeUndefined();
  expect(defaultValues.matchRefreshRate).toBe(true);

  saveSettings({ ...defaultValues, matchRefreshRate: false });
  expect(loadSettings().matchRefreshRate).toBe(false);
});
