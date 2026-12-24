import type { Api } from "@jellyfin/sdk";
import type { MediaStream } from "@jellyfin/sdk/lib/generated-client/models";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useSettings } from "@/utils/atoms/settings";
import type { DirectStream } from "../direct/useDirectPlayerMedia";
import { captionStyle } from "./captionStyle";
import { type Cue, cuesAt, parseCues, type TrackEvent } from "./cues";
import css from "./Subtitles.module.css";
import { subtitleKind } from "./subtitleKind";

type VideoRef = RefObject<HTMLVideoElement | null>;

const ASSETS = process.env.EXPO_BASE_URL ?? "";
const LIBASS = `${ASSETS}/libass`;

/** Runs before every frame the browser draws: `timeupdate` comes four times a second, too late for a line. */
const useEveryFrame = (run: () => void) => {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      latest.current();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
};

/** On a phone held upright the picture is a strip; its words still have to be read. */
const LEAST_HEIGHT = 330;

/** The height a 16:9 picture has in the window: a wide film's text is no smaller for its black bars. */
const useFrameHeight = (video: VideoRef) => {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!video.current) return;
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setHeight(
        Math.max(
          LEAST_HEIGHT,
          Math.min(contentRect.height, (contentRect.width * 9) / 16),
        ),
      ),
    );
    observer.observe(video.current);
    return () => observer.disconnect();
  }, [video]);
  return height;
};

/** Plain subtitles, in the look chosen in Settings. */
function TextSubtitles({
  video,
  url,
  atTop,
}: {
  video: VideoRef;
  url: string;
  atTop: boolean;
}) {
  const { settings } = useSettings();
  const height = useFrameHeight(video);
  const cues = useRef<Cue[]>([]);
  const [shown, setShown] = useState<Cue[]>([]);

  useEffect(() => {
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((response) => response.json())
      .then(({ TrackEvents }: { TrackEvents: TrackEvent[] }) => {
        cues.current = parseCues(TrackEvents);
      })
      .catch(() => {});
    return () => stop.abort();
  }, [url]);

  useEveryFrame(() => {
    const now = cuesAt(cues.current, video.current?.currentTime ?? 0);
    setShown((before) =>
      before.length === now.length && before.every((cue, i) => cue === now[i])
        ? before
        : now,
    );
  });

  const lines = (top: boolean) =>
    shown
      .filter((cue) => (cue.top || atTop) === top)
      .map((cue) => (
        <p key={`${cue.start}-${cue.parts[0].text}`}>
          <span style={captionStyle(settings, height)}>
            {cue.parts.map((part, i) =>
              part.italic ? <i key={i}>{part.text}</i> : part.text,
            )}
          </span>
        </p>
      ));
  return (
    <>
      <div className={`${css.top} ${atTop ? css.beside : ""}`}>
        {lines(true)}
      </div>
      <div className={css.bottom}>{lines(false)}</div>
    </>
  );
}

/** Styled subtitles, drawn by libass as their maker placed them. */
function StyledSubtitles({
  video,
  url,
  fonts,
}: {
  video: VideoRef;
  url: string;
  fonts: string[];
}) {
  const fontList = fonts.join("\n");
  useEffect(() => {
    let gone = false;
    let dispose = () => {};
    void import("@jellyfin/libass-wasm").then(({ default: Octopus }) => {
      if (gone || !video.current) return;
      const octopus = new Octopus({
        video: video.current,
        subUrl: url,
        fonts: fontList ? fontList.split("\n") : [],
        workerUrl: `${LIBASS}/subtitles-octopus-worker.js`,
        fallbackFont: `${LIBASS}/default.woff2`,
        targetFps: 24,
        dropAllAnimations: false,
      });
      dispose = () => octopus.dispose();
    });
    return () => {
      gone = true;
      dispose();
    };
  }, [video, url, fontList]);
  return null;
}

/** A Blu-ray's subtitles are pictures the size of its frame. */
function PictureSubtitles({ video, url }: { video: VideoRef; url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<((time: number) => void) | null>(null);
  useEffect(() => {
    let gone = false;
    let dispose = () => {};
    void import("libpgs").then(({ PgsRenderer }) => {
      if (gone || !canvas.current) return;
      const renderer = new PgsRenderer({
        canvas: canvas.current,
        subUrl: url,
        workerUrl: `${ASSETS}/libpgs/libpgs.worker.js`,
      });
      draw.current = (time) => renderer.renderAtTimestamp(time);
      dispose = () => renderer.dispose();
    });
    return () => {
      gone = true;
      draw.current = null;
      dispose();
    };
  }, [url]);
  useEveryFrame(() => draw.current?.(video.current?.currentTime ?? 0));
  return <canvas ref={canvas} className={css.pictures} />;
}

/** The chosen subtitles, over the video and in step with it. */
export function Subtitles({
  video,
  api,
  itemId,
  stream,
  track,
  atTop,
}: {
  video: VideoRef;
  api: Api | null;
  itemId: string;
  stream: DirectStream | null;
  track: MediaStream | undefined;
  /** Lifts plain subtitles clear of the open list, so a choice is seen as it is made. */
  atTop: boolean;
}) {
  const kind = subtitleKind(track);
  const source = stream?.mediaSource;
  if (!api || !source?.Id || !track || !kind || kind === "burnedIn") {
    return null;
  }
  const base = `${api.basePath}/Videos/${itemId}/${source.Id}`;
  const key = `ApiKey=${api.accessToken}`;
  const file = (format: string) =>
    `${base}/Subtitles/${track.Index}/0/Stream.${format}?${key}`;
  if (kind === "text") {
    return (
      <TextSubtitles
        key={track.Index}
        video={video}
        url={file("js")}
        atTop={atTop}
      />
    );
  }
  if (kind === "pictures") {
    // A new canvas each time: its drawing is handed to a worker for good.
    return (
      <PictureSubtitles key={track.Index} video={video} url={file("pgssub")} />
    );
  }
  return (
    <StyledSubtitles
      video={video}
      url={file("ass")}
      fonts={(source.MediaAttachments ?? [])
        .filter((attached) => /font|ttf|otf/i.test(attached.MimeType ?? ""))
        .map((attached) => `${base}/Attachments/${attached.Index}?${key}`)}
    />
  );
}
