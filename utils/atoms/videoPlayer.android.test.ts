import { stubReactNative } from "@/test-utils/reactNative";

describe("the player on an Android phone", () => {
  stubReactNative({ OS: "android" });
  const load = () => require("./videoPlayer") as typeof import("./videoPlayer");

  // Its setting is gone: whoever had chosen Native plays in the one that is left.
  test("a stored Native plays in the app's own controls", () => {
    const { getActiveVideoPlayer, isNativeChromeActive, VideoPlayer } = load();
    const settings = { videoPlayer: VideoPlayer.Native };
    expect(getActiveVideoPlayer(settings)).toBe(VideoPlayer.MPV);
    expect(isNativeChromeActive(settings)).toBe(false);
    expect(isNativeChromeActive({})).toBe(false);
  });
});
