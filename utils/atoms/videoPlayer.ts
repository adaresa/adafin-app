import { Platform } from "react-native";
import type { Settings } from "./settings";

// Video player enum. MPV is the universal default; ExoPlayer is an
// opt-in alternative on Android TV, selectable via settings.videoPlayer.
// Native is the fully-native chrome (iOS/Android mobile, plus the TV
// toggles) — it decodes with the selected engine, see
// getActiveVideoPlayerEngine.
export enum VideoPlayer {
  MPV = 0,
  ExoPlayer = 1,
  Native = 2,
}

/**
 * Whether ExoPlayer's native module is available on the current platform.
 * ExoPlayer only ships for Android TV; on any other platform a persisted
 * `videoPlayer: ExoPlayer` preference (e.g. MMKV roaming) must fall back
 * to MPV rather than crash on requireNativeView().
 */
export const isExoPlayerSupported =
  Platform.OS === "android" && Platform.isTV === true;

/**
 * Whether the fully-native player is available on the current platform.
 * It ships for iPhone/iPad and Android mobile/tablet (not TV); on iOS it is
 * the default, on Android it is currently opt-in via settings.
 */
export const isNativePlayerSupported =
  (Platform.OS === "ios" || Platform.OS === "android") &&
  Platform.isTV !== true;

/**
 * Whether the fully-native player can run on the current platform as the
 * Apple TV variant. Like iPhone/iPad it is the default, with the
 * `nativeVideoPlayerTV` setting as the opt-out, and it requires tvOS 26+ —
 * the chrome is built on native glass Menus and other 26-era APIs, so older
 * boxes keep the JS player unconditionally.
 */
export const isNativePlayerSupportedTV =
  Platform.OS === "ios" &&
  Platform.isTV === true &&
  Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * Whether the fully-native player can run on the current platform as the
 * Android TV variant. It is opt-in via `nativeVideoPlayerAndroidTV` (default false),
 * and requires Android TV.
 */
export const isNativePlayerSupportedAndroidTV =
  Platform.OS === "android" && Boolean(Platform.isTV);

/**
 * The DECODING ENGINE for the current settings — never `Native`. MPV is the
 * universal default; ExoPlayer is an opt-in alternative on Android TV. The
 * engine axis is independent of the controls axis: the fully-native chrome
 * decodes with this same engine (see NativePlayerConfig.engine), so the
 * device profile and the chrome's engine must both resolve from here.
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
  if (isExoPlayerSupported && settings?.videoPlayer === VideoPlayer.ExoPlayer) {
    return VideoPlayer.ExoPlayer;
  }
  return VideoPlayer.MPV;
};

/**
 * Resolve what actually RENDERS for the current settings: the fully-native
 * chrome when it is active, otherwise the JS-route engine view. The native
 * toggles pick the CONTROLS layer only — the chrome decodes with
 * getActiveVideoPlayerEngine, so this function says nothing about the
 * engine (use getActivePlayerType for that).
 *
 * On iPhone/iPad the chrome is the default: an unset `videoPlayer` (user
 * never chose) or an explicit `Native` selection resolves to Native, while
 * an explicit MPV choice is the opt-out and wins. On Apple TV (tvOS 26+) the
 * chrome is likewise the default with `nativeVideoPlayerTV` as the opt-out;
 * on Android TV it is opt-in via `nativeVideoPlayerAndroidTV`. The platform
 * capability gates are folded in here so a caller is never told one thing
 * renders while another actually does — that mismatch would let Jellyfin
 * pick a stream for the wrong renderer.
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
    ((Platform.OS === "ios" && settings?.videoPlayer === undefined) ||
      settings?.videoPlayer === VideoPlayer.Native)
  ) {
    return VideoPlayer.Native;
  }
  return getActiveVideoPlayerEngine(settings);
};

/**
 * Should a play request be handed to the fully-native chrome? The routing
 * predicate for usePlayMedia and the WS "Play" handler — the engine choice
 * travels along inside the presented config.
 */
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

/**
 * The lowercase player-type identifier that `generateDeviceProfile` expects.
 * This is the ENGINE, always — even while the chrome presents. A chrome-on-
 * ExoPlayer session must negotiate the ExoPlayer profile, and
 * buildNativePlayerConfig passes the same value as the config's engine.
 */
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
