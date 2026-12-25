import { requireNativeView } from "expo";
import * as React from "react";
import { useImperativeHandle, useRef } from "react";

import { forwardNativeMethods } from "./forwardNativeMethods";
import { MpvPlayerViewProps, MpvPlayerViewRef } from "./MpvPlayer.types";

const NativeView: React.ComponentType<MpvPlayerViewProps & { ref?: any }> =
  requireNativeView("MpvPlayer");

const PIP_LOG = "[PiP] MpvPlayerView.tsx:";

export default React.forwardRef<MpvPlayerViewRef, MpvPlayerViewProps>(
  function MpvPlayerView(props, ref) {
    const nativeRef = useRef<any>(null);

    useImperativeHandle(ref, () => ({
      ...forwardNativeMethods(nativeRef, [
        "getSubtitleTracks",
        "setSubtitleDelay",
        "setSubtitleStyle",
      ]),
      // Android only: iOS's view has none of these.
      setAudioDelay: async (seconds) => {
        await nativeRef.current?.setAudioDelay?.(seconds);
      },
      applySyncPlayCommand: async (command) =>
        (await nativeRef.current?.applySyncPlayCommand?.(command)) ?? false,
      cancelSyncPlayCommands: async () => {
        await nativeRef.current?.cancelSyncPlayCommands?.();
      },
      updateInPictureInPicture: async ({
        source,
        nowPlayingMetadata,
        syncPlay,
      }) => {
        await nativeRef.current?.updateInPictureInPicture?.(
          source ?? null,
          nowPlayingMetadata ?? null,
          syncPlay ?? null,
        );
      },
      startPictureInPicture: async () => {
        console.log(PIP_LOG, "startPictureInPicture → native");
        await nativeRef.current?.startPictureInPicture();
        console.log(PIP_LOG, "startPictureInPicture ← native returned");
      },
      stopPictureInPicture: async () => {
        console.log(PIP_LOG, "stopPictureInPicture → native");
        await nativeRef.current?.stopPictureInPicture();
        console.log(PIP_LOG, "stopPictureInPicture ← native returned");
      },
      isPictureInPictureSupported: async () => {
        const result = await nativeRef.current?.isPictureInPictureSupported();
        console.log(PIP_LOG, "isPictureInPictureSupported =", result);
        return result;
      },
      isPictureInPictureActive: async () => {
        const result = await nativeRef.current?.isPictureInPictureActive();
        console.log(PIP_LOG, "isPictureInPictureActive =", result);
        return result;
      },
    }));

    return <NativeView ref={nativeRef} {...props} />;
  },
);
