import { Platform } from "react-native";
import type { Settings } from "./settings";

// Native is the fully native chrome; it decodes with getActiveVideoPlayerEngine.
export enum VideoPlayer {
  MPV = 0,
  ExoPlayer = 1,
  Native = 2,
}

// ExoPlayer ships on Android TV only, where it is the default: mpv hangs on the
// Shield and shows HDR as SDR. A persisted ExoPlayer choice elsewhere falls back
// to MPV rather than crash on requireNativeView().
const isExoPlayerSupported =
  Platform.OS === "android" && Platform.isTV === true;

export const isNativePlayerSupported =
  Platform.OS === "ios" && Platform.isTV !== true;

/** Android phones play in the JS controls; only a SyncPlay group still opens the native player. */
export const isNativePlayerForGroupsOnly =
  Platform.OS === "android" && Platform.isTV !== true;

// tvOS 26+: the chrome is built on glass Menus and other 26-era APIs.
export const isNativePlayerSupportedTV =
  Platform.OS === "ios" &&
  Platform.isTV === true &&
  Number.parseInt(String(Platform.Version), 10) >= 26;

export const isNativePlayerSupportedAndroidTV =
  Platform.OS === "android" && Boolean(Platform.isTV);

/**
 * The decoding engine, never `Native`. The native chrome decodes with it too,
 * so the device profile and the chrome's engine both resolve from here.
 */
export const getActiveVideoPlayerEngine = (
  settings:
    | Partial<
        Pick<
          Settings,
          "videoPlayer" | "nativeVideoPlayerTV" | "nativeVideoPlayerAndroidTV"
        >
      >
    | null
    | undefined,
): VideoPlayer => {
  return isExoPlayerSupported && settings?.videoPlayer !== VideoPlayer.MPV
    ? VideoPlayer.ExoPlayer
    : VideoPlayer.MPV;
};

/**
 * What renders: the native chrome when active, else the engine view. The chrome
 * is the default on iPhone/iPad (unset `videoPlayer`) and Apple TV, opt-in on
 * Android TV. Android phones have none: a stored `Native` there plays in the JS
 * controls. Platform gates live here so Jellyfin never picks a stream for a
 * renderer that does not run.
 */
export const getActiveVideoPlayer = (
  settings:
    | Partial<
        Pick<
          Settings,
          "videoPlayer" | "nativeVideoPlayerTV" | "nativeVideoPlayerAndroidTV"
        >
      >
    | null
    | undefined,
): VideoPlayer => {
  if (isNativePlayerSupportedTV && settings?.nativeVideoPlayerTV !== false) {
    return VideoPlayer.Native;
  }
  if (
    isNativePlayerSupportedAndroidTV &&
    settings?.nativeVideoPlayerAndroidTV === true
  ) {
    return VideoPlayer.Native;
  }
  if (
    isNativePlayerSupported &&
    (settings?.videoPlayer === undefined ||
      settings?.videoPlayer === VideoPlayer.Native)
  ) {
    return VideoPlayer.Native;
  }
  return getActiveVideoPlayerEngine(settings);
};

export const isNativeChromeActive = (
  settings:
    | Partial<
        Pick<
          Settings,
          "videoPlayer" | "nativeVideoPlayerTV" | "nativeVideoPlayerAndroidTV"
        >
      >
    | null
    | undefined,
): boolean => getActiveVideoPlayer(settings) === VideoPlayer.Native;

// The engine, even while the chrome presents: chrome-on-ExoPlayer must
// negotiate the ExoPlayer profile.
export const getActivePlayerType = (
  settings:
    | Partial<
        Pick<
          Settings,
          "videoPlayer" | "nativeVideoPlayerTV" | "nativeVideoPlayerAndroidTV"
        >
      >
    | null
    | undefined,
): "mpv" | "exoplayer" => {
  return getActiveVideoPlayerEngine(settings) === VideoPlayer.ExoPlayer
    ? "exoplayer"
    : "mpv";
};
