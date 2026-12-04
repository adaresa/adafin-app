import * as React from "react";
import type { MpvPlayerViewProps, MpvPlayerViewRef } from "@/modules";
import { MpvPlayerView } from "@/modules";
import { ExoPlayerView } from "@/modules/exoplayer-player";
import {
  getActiveVideoPlayerEngine,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";

// By engine, not renderer: the stream was negotiated for the selected engine.
export const VideoPlayerView = React.forwardRef<
  MpvPlayerViewRef,
  MpvPlayerViewProps
>(function VideoPlayerView(props, ref) {
  const { settings } = useSettings();
  const useExo = getActiveVideoPlayerEngine(settings) === VideoPlayer.ExoPlayer;

  const Player = useExo ? ExoPlayerView : MpvPlayerView;
  return <Player ref={ref} {...props} />;
});
