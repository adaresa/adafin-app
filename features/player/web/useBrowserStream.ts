import Hls from "hls.js";
import { type RefObject, useEffect } from "react";
import { ticksToSeconds } from "@/utils/time";
import type { DirectStream } from "../direct/useDirectPlayerMedia";

/** Puts a negotiated stream into a `<video>`: hls.js for a playlist, the browser itself for a file. */
export const useBrowserStream = (
  video: RefObject<HTMLVideoElement | null>,
  stream: DirectStream | null,
  startTicks: number,
  onFailure: () => void,
) => {
  useEffect(() => {
    const element = video.current;
    if (!element || !stream) return;
    const start = ticksToSeconds(startTicks);
    // Browsers may refuse sound before a click; Play then starts it.
    const play = () => void element.play().catch(() => {});
    if (stream.mediaSource.TranscodingUrl && Hls.isSupported()) {
      const hls = new Hls({ startPosition: start, maxBufferLength: 60 });
      hls.on(Hls.Events.MANIFEST_PARSED, play);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else onFailure();
      });
      hls.loadSource(stream.url);
      hls.attachMedia(element);
      return () => hls.destroy();
    }
    const ready = () => {
      element.currentTime = start;
      play();
    };
    element.addEventListener("loadedmetadata", ready, { once: true });
    element.src = stream.url;
    return () => {
      element.removeEventListener("loadedmetadata", ready);
      element.removeAttribute("src");
      element.load();
    };
    // The start is the stream's own: a later position must not reload it.
  }, [stream]);
};
