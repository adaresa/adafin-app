import SubtitlesOctopus from "@jellyfin/libass-wasm";
import type { Api } from "@jellyfin/sdk";
import { type RefObject, useEffect, useState } from "react";
import type { DirectStream } from "../direct/useDirectPlayerMedia";

const LIBASS = `${process.env.EXPO_BASE_URL ?? ""}/libass`;

const TICKS_PER_SECOND = 10_000_000;

interface Cue {
  text: string;
  start: number;
  end: number;
}

interface TrackEvent {
  Text: string;
  StartPositionTicks: number;
  EndPositionTicks: number;
}

/** The words of a plain subtitle, without the markup and positioning it can carry. */
const plain = (text: string) =>
  new DOMParser()
    .parseFromString(
      text.replace(/\{\\[^}]*\}/g, "").replace(/\\N|<br\s*\/?>/gi, "\n"),
      "text/html",
    )
    .body.textContent.trim();

/**
 * The chosen subtitles over the video. Styled ones are drawn by libass as
 * their maker placed them; the text of all others is returned, for the page to
 * draw in its own way.
 */
export const useSubtitles = (
  video: RefObject<HTMLVideoElement | null>,
  api: Api | null,
  stream: DirectStream | null,
  index: number,
  time: number,
): string | null => {
  const [cues, setCues] = useState<Cue[]>([]);
  const source = stream?.mediaSource;
  const track = source?.MediaStreams?.find(
    (s) => s.Type === "Subtitle" && s.Index === index,
  );
  const styled = track?.Codec === "ass" || track?.Codec === "ssa";
  const base =
    api && source?.Id && track?.IsTextSubtitleStream
      ? `${api.basePath}/Videos/${source.Id}/${source.Id}`
      : undefined;
  const key = `ApiKey=${api?.accessToken}`;

  useEffect(() => {
    setCues([]);
    if (!base || styled) return;
    const stop = new AbortController();
    fetch(`${base}/Subtitles/${index}/0/Stream.js?${key}`, {
      signal: stop.signal,
    })
      .then((response) => response.json())
      .then(({ TrackEvents }: { TrackEvents: TrackEvent[] }) =>
        setCues(
          TrackEvents.map((event) => ({
            text: plain(event.Text),
            start: event.StartPositionTicks / TICKS_PER_SECOND,
            end: event.EndPositionTicks / TICKS_PER_SECOND,
          })),
        ),
      )
      .catch(() => {});
    return () => stop.abort();
  }, [base, styled, index, key]);

  useEffect(() => {
    if (!base || !styled || !video.current) return;
    const fonts = (source?.MediaAttachments ?? [])
      .filter((file) => /font|ttf|otf/i.test(file.MimeType ?? ""))
      .map((file) => `${base}/Attachments/${file.Index}?${key}`);
    const octopus = new SubtitlesOctopus({
      video: video.current,
      subUrl: `${base}/Subtitles/${index}/0/Stream.ass?${key}`,
      fonts,
      workerUrl: `${LIBASS}/subtitles-octopus-worker.js`,
      fallbackFont: `${LIBASS}/default.woff2`,
      targetFps: 24,
      dropAllAnimations: false,
    });
    return () => octopus.dispose();
  }, [base, styled, index, key]);

  return (
    cues
      .filter((cue) => time >= cue.start && time < cue.end)
      .map((cue) => cue.text)
      .join("\n") || null
  );
};
