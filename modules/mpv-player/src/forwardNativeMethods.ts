import type { RefObject } from "react";
import type { MpvPlayerViewRef } from "./MpvPlayer.types";

const SHARED = [
  "play",
  "pause",
  "destroy",
  "seekTo",
  "seekBy",
  "setSpeed",
  "getSpeed",
  "setMute",
  "isPaused",
  "getCurrentPosition",
  "getDuration",
  "setSubtitleTrack",
  "disableSubtitles",
  "getCurrentSubtitleTrack",
  "setSubtitlePosition",
  "setSubtitleScale",
  "setSubtitleMarginY",
  "setSubtitleAlignX",
  "setSubtitleAlignY",
  "setSubtitleFontSize",
  "setSubtitleBackgroundColor",
  "setSubtitleBorderStyle",
  "setSubtitleAssOverride",
  "getAudioTracks",
  "setAudioTrack",
  "getCurrentAudioTrack",
  "setZoomedToFill",
  "isZoomedToFill",
  "getTechnicalInfo",
] as const;

/** The ref methods an engine view passes straight to its native view. */
export const forwardNativeMethods = <K extends keyof MpvPlayerViewRef>(
  nativeRef: RefObject<any>,
  extra: readonly K[] = [],
) => ({
  ...(Object.fromEntries(
    [...SHARED, ...extra].map((name) => [
      name,
      async (...args: unknown[]) => await nativeRef.current?.[name](...args),
    ]),
  ) as Pick<MpvPlayerViewRef, (typeof SHARED)[number] | K>),
  addSubtitleFile: async (url: string, select = true) => {
    await nativeRef.current?.addSubtitleFile(url, select);
  },
});
