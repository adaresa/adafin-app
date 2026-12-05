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

/**
 * The ref methods an engine view passes straight to its native view. Expo native
 * functions reject extra arguments, so setters pass exactly one and the rest none;
 * only getters resolve with the native result.
 */
export const forwardNativeMethods = <K extends keyof MpvPlayerViewRef>(
  nativeRef: RefObject<any>,
  extra: readonly K[] = [],
) => ({
  ...(Object.fromEntries(
    [...SHARED, ...extra].map((name) => {
      const arity = /^(set|seek)/.test(name) ? 1 : 0;
      const returns = /^(get|is)/.test(name);
      return [
        name,
        async (...args: unknown[]) => {
          const result = await nativeRef.current?.[name](
            ...args.slice(0, arity),
          );
          return returns ? result : undefined;
        },
      ];
    }),
  ) as Pick<MpvPlayerViewRef, (typeof SHARED)[number] | K>),
  addSubtitleFile: async (url: string, select = true) => {
    await nativeRef.current?.addSubtitleFile(url, select);
  },
});
