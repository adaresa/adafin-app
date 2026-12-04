import { requireNativeView } from "expo";
import * as React from "react";
import { useImperativeHandle, useRef } from "react";

import type {
  MpvPlayerViewProps,
  MpvPlayerViewRef,
  SubtitleStyleConfig,
} from "@/modules/mpv-player";
import { forwardNativeMethods } from "@/modules/mpv-player/src/forwardNativeMethods";

const NativeView: React.ComponentType<MpvPlayerViewProps & { ref?: any }> =
  requireNativeView("ExoPlayer");

const mpvColorToRgba = (color: string) =>
  color.startsWith("#") && color.length === 9
    ? `#${color.slice(3)}${color.slice(1, 3)}`
    : color;

/**
 * The same `MpvPlayerViewRef` as `MpvPlayerView`, so callers can swap the two.
 * The native side implements PiP and the ASS override as no-ops.
 */
export default React.forwardRef<MpvPlayerViewRef, MpvPlayerViewProps>(
  function ExoPlayerView(props, ref) {
    const nativeRef = useRef<any>(null);

    useImperativeHandle(ref, () => ({
      ...forwardNativeMethods(nativeRef, [
        "startPictureInPicture",
        "stopPictureInPicture",
        "isPictureInPictureSupported",
        "isPictureInPictureActive",
      ]),
      getSubtitleTracks: async () => {
        return (await nativeRef.current?.getSubtitleTracks()) ?? [];
      },
      setSubtitleStyle: async (style: SubtitleStyleConfig) => {
        if (style.fontSize !== undefined) {
          await nativeRef.current?.setSubtitleFontSize(style.fontSize);
        }
        if (style.color !== undefined) {
          await nativeRef.current?.setSubtitleColor(style.color);
        }
        if (style.font !== undefined) {
          await nativeRef.current?.setSubtitleFont(style.font);
        }
        if (style.background) {
          await nativeRef.current?.setSubtitleBackgroundColor(
            mpvColorToRgba(style.background),
          );
          await nativeRef.current?.setSubtitleBorderStyle("background-box");
        } else if (style.background !== undefined) {
          await nativeRef.current?.setSubtitleBorderStyle("outline-and-shadow");
          await nativeRef.current?.setSubtitleBackgroundColor("#00000000");
        }
      },
    }));

    return <NativeView ref={nativeRef} {...props} />;
  },
);
