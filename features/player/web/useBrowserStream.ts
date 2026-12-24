import Hls, { type ErrorData } from "hls.js";
import { type RefObject, useEffect, useRef } from "react";
import type { DirectStream } from "../direct/useDirectPlayerMedia";

/** Why a stream stopped: this browser can't play it, the server can't be reached, or neither. */
export type StreamTrouble = "unplayable" | "offline" | "failed";

/** A second failure this soon after a repair is not a hiccup. */
const REPAIR_HOLDS_MS = 10_000;

/** The browser turned the codec down outright: repairing the decoder changes nothing. */
const REFUSED = new Set<string>([
  Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR,
  Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR,
  Hls.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR,
]);

/** What a fatal hls.js error comes down to; "repair" while that may still help. */
export const hlsTrouble = (
  data: Pick<ErrorData, "type" | "details"> & { response?: { code?: number } },
  sinceRepairMs: number,
): StreamTrouble | "repair" => {
  switch (data.type) {
    case Hls.ErrorTypes.MEDIA_ERROR:
      return REFUSED.has(data.details) || sinceRepairMs < REPAIR_HOLDS_MS
        ? "unplayable"
        : "repair";
    case Hls.ErrorTypes.MUX_ERROR:
      return "unplayable";
    case Hls.ErrorTypes.NETWORK_ERROR: {
      const code = data.response?.code ?? 0;
      // A proxy answers for a server that is restarting.
      return code === 0 || (code >= 502 && code <= 504) ? "offline" : "failed";
    }
    default:
      return "failed";
  }
};

/** A playlist's codec by the name the server uses for it. */
export const codecName = (codec: string | undefined): string | undefined => {
  if (!codec) return undefined;
  if (/^avc/.test(codec)) return "h264";
  if (/^(hvc|hev|dvh)/.test(codec)) return "hevc";
  if (/^av01/.test(codec)) return "av1";
  return undefined;
};

/**
 * Puts a negotiated stream into a `<video>`: hls.js for a playlist, the browser
 * itself for a file.
 */
export const useBrowserStream = ({
  video,
  stream,
  startAt,
  startPaused,
  onRefusedPlay,
  isServerThere,
  onTrouble,
}: {
  video: RefObject<HTMLVideoElement | null>;
  stream: DirectStream | null;
  /** In seconds, asked as the stream is loaded. */
  startAt: () => number;
  /** Asked then too: a paused video that changes its sound track stays paused. */
  startPaused: () => boolean;
  /** The browser wants a click before it plays sound. */
  onRefusedPlay: () => void;
  isServerThere: () => Promise<boolean>;
  /** With the picture's codec, where the playlist named it. */
  onTrouble: (trouble: StreamTrouble, videoCodec?: string) => void;
}) => {
  const asked = {
    startAt,
    startPaused,
    onRefusedPlay,
    isServerThere,
    onTrouble,
  };
  const latest = useRef(asked);
  useEffect(() => {
    latest.current = asked;
  });

  useEffect(() => {
    const element = video.current;
    if (!element || !stream) return;
    const start = latest.current.startAt();
    const paused = latest.current.startPaused();
    let told = false;
    let carried: string | undefined;
    const tell = (trouble: StreamTrouble) => {
      if (told) return;
      told = true;
      latest.current.onTrouble(trouble, carried);
    };
    const play = () => {
      if (paused) return;
      element.play().catch((error: DOMException) => {
        if (error.name === "NotAllowedError") latest.current.onRefusedPlay();
      });
    };
    const hasPicture = stream.mediaSource.MediaStreams?.some(
      (track) => track.Type === "Video",
    );
    // Some browsers play the sound of a picture they can't decode.
    const checkPicture = () => {
      if (hasPicture && element.videoWidth === 0) tell("unplayable");
    };
    element.addEventListener("loadeddata", checkPicture);

    const file = !stream.mediaSource.TranscodingUrl || !Hls.isSupported();
    if (!file) {
      const hls = new Hls({
        startPosition: start,
        maxBufferLength: 60,
        backBufferLength: 90,
      });
      let repairedAt = Number.NEGATIVE_INFINITY;
      // Read before hls.js drops the levels this browser turns down.
      hls.on(Hls.Events.MANIFEST_LOADED, (_event, { levels }) => {
        carried = codecName(levels[0]?.videoCodec);
      });
      hls.on(Hls.Events.MANIFEST_PARSED, play);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        const trouble = hlsTrouble(data, performance.now() - repairedAt);
        if (trouble !== "repair") return tell(trouble);
        repairedAt = performance.now();
        hls.recoverMediaError();
        play();
      });
      hls.loadSource(stream.url);
      hls.attachMedia(element);
      return () => {
        told = true;
        element.removeEventListener("loadeddata", checkPicture);
        hls.destroy();
      };
    }

    const ready = () => {
      if (start > 0) element.currentTime = start;
      play();
    };
    // A file that can't be fetched is "not supported" too, so ask the server first.
    const failed = async () => {
      const offline =
        element.error?.code === MediaError.MEDIA_ERR_NETWORK ||
        !(await latest.current.isServerThere());
      tell(offline ? "offline" : "unplayable");
    };
    element.addEventListener("loadedmetadata", ready, { once: true });
    element.addEventListener("error", failed);
    element.src = stream.url;
    return () => {
      told = true;
      element.removeEventListener("loadeddata", checkPicture);
      element.removeEventListener("loadedmetadata", ready);
      element.removeEventListener("error", failed);
      element.removeAttribute("src");
      element.load();
    };
  }, [stream, video]);
};
