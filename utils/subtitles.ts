import { Platform } from "react-native";

export { hasCustomSubtitleStyle } from "@/features/player/subtitleStyle";

/**
 * mpv scales subtitles with the video, so a letterboxed video shrinks them.
 * `sub-scale-with-window=yes` would compensate but is uncapped, so the boost
 * is applied here, capped.
 */

/** The subtitle preview's sample video. */
export const SUBTITLE_PREVIEW_VIDEO_WIDTH = 1280;
export const SUBTITLE_PREVIEW_VIDEO_HEIGHT = 720;

const MAX_SUBTITLE_BOOST = 3;

// TV is read from farther away; the stored scale stays the same, only the render grows.
const TV_SUBTITLE_SCALE_MULTIPLIER = 1.25;

// Tuned per player and platform on devices. Render-time only, so the stored
// scale means the same across players.
const ANDROID_MPV_SUBTITLE_SCALE_MULTIPLIER = 1.25 * 1.15;
const ANDROID_EXOPLAYER_SUBTITLE_SCALE_MULTIPLIER = 1.25 * 0.6;
const ANDROID_MOBILE_MPV_SUBTITLE_SCALE_MULTIPLIER = 1.2;
const IOS_MOBILE_MPV_SUBTITLE_SCALE_MULTIPLIER = 1.25 * 1.35;
const ANDROID_TV_MPV_SUBTITLE_SCALE_MULTIPLIER = 1;
const IOS_TV_MPV_SUBTITLE_SCALE_MULTIPLIER = 0.875 * 1.05 * 1.05;

const getPlatformScaleMultiplier = (playerType: "mpv" | "exoplayer") => {
  const tv = Platform.isTV ? TV_SUBTITLE_SCALE_MULTIPLIER : 1;
  if (playerType === "exoplayer") {
    return (
      tv *
      (Platform.OS === "android"
        ? ANDROID_EXOPLAYER_SUBTITLE_SCALE_MULTIPLIER
        : 1)
    );
  }
  if (Platform.OS === "android") {
    return (
      tv *
      ANDROID_MPV_SUBTITLE_SCALE_MULTIPLIER *
      (Platform.isTV
        ? ANDROID_TV_MPV_SUBTITLE_SCALE_MULTIPLIER
        : ANDROID_MOBILE_MPV_SUBTITLE_SCALE_MULTIPLIER)
    );
  }
  if (Platform.OS !== "ios") return tv;
  return (
    tv *
    (Platform.isTV
      ? IOS_TV_MPV_SUBTITLE_SCALE_MULTIPLIER
      : IOS_MOBILE_MPV_SUBTITLE_SCALE_MULTIPLIER)
  );
};

// Equal stored margins look the same across platforms.
const ANDROID_MOBILE_SUBTITLE_MARGIN_Y_MULTIPLIER = 1.4;
const IOS_MOBILE_SUBTITLE_MARGIN_Y_MULTIPLIER = 1.2;
const TV_SUBTITLE_MARGIN_Y_MULTIPLIER = 2;

// mpv's default font size is calibrated for desktop windows and reads too
// large on mobile and TV.
const SUBTITLE_BASE_FACTOR = 0.6;

export const getSubtitleBaseScaleMultiplier = (
  playerType: "mpv" | "exoplayer" = "mpv",
): number => SUBTITLE_BASE_FACTOR * getPlatformScaleMultiplier(playerType);

/** The scale to pass to `setSubtitleScale`; `baseScale` 1.0 is normal. */
export const getEffectiveSubtitleScale = (
  baseScale: number,
  videoWidth?: number | null,
  videoHeight?: number | null,
  screenWidth: number = 0,
  screenHeight: number = 0,
  playerType: "mpv" | "exoplayer" = "mpv",
  asPictures = false,
): number => {
  // Subtitles stored as pictures can't wrap: larger than drawn, their ends leave the screen.
  if (asPictures && playerType === "mpv") return Math.min(baseScale, 1);

  const scaled = baseScale * getSubtitleBaseScaleMultiplier(playerType);

  // ExoPlayer sizes text as a share of its viewport, already independent of
  // letterboxing; mpv's compensation would make it enormous.
  if (
    playerType === "exoplayer" ||
    !videoWidth ||
    !videoHeight ||
    screenWidth <= 0 ||
    screenHeight <= 0
  ) {
    return scaled;
  }

  const containScale = Math.min(
    screenWidth / videoWidth,
    screenHeight / videoHeight,
  );
  const boost =
    containScale < 1 ? Math.min(1 / containScale, MAX_SUBTITLE_BOOST) : 1;

  // Video zoom is not an input: native renderers map this size into their viewport once.
  return Math.round(scaled * boost * 100) / 100;
};

export const getDisplayVideoDimensions = (
  width?: number | null,
  height?: number | null,
  rotation?: number | null,
): { width?: number; height?: number } => {
  const normalizedRotation = (((rotation ?? 0) % 360) + 360) % 360;
  return normalizedRotation === 90 || normalizedRotation === 270
    ? { width: height ?? undefined, height: width ?? undefined }
    : { width: width ?? undefined, height: height ?? undefined };
};

export const getEffectiveSubtitleMarginY = (margin: number): number => {
  if (Platform.isTV) {
    return Math.round(margin * TV_SUBTITLE_MARGIN_Y_MULTIPLIER);
  }
  if (Platform.OS === "android") {
    return Math.round(margin * ANDROID_MOBILE_SUBTITLE_MARGIN_Y_MULTIPLIER);
  }
  if (Platform.OS === "ios") {
    return Math.round(margin * IOS_MOBILE_SUBTITLE_MARGIN_Y_MULTIPLIER);
  }
  return margin;
};
