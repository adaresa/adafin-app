import type { CSSProperties } from "react";
import type { Settings } from "@/utils/atoms/settings";

/** A medium line of subtitles, as part of the picture's height. */
const LINE = 0.047;

/**
 * The look of plain subtitles, on the element that holds the words. The size
 * follows `videoHeight`, the height the picture is drawn at in CSS pixels, so
 * a preview and the full screen show the same thing.
 */
export const captionStyle = (
  settings: Pick<
    Settings,
    "subtitleColor" | "subtitleSize" | "subtitleBackground"
  > &
    Partial<Pick<Settings, "subtitleBackgroundOpacity">>,
  videoHeight: number,
): CSSProperties => {
  const box = settings.subtitleBackground;
  const opacity = (settings.subtitleBackgroundOpacity ?? 60) / 100;
  return {
    color: settings.subtitleColor,
    fontFamily: "var(--sans)",
    fontSize: Math.round(videoHeight * LINE * settings.subtitleSize * 10) / 10,
    fontWeight: 500,
    lineHeight: box ? 1.45 : 1.3,
    whiteSpace: "pre-line",
    ...(box
      ? {
          backgroundColor: `rgb(0 0 0 / ${opacity})`,
          padding: "0.1em 0.4em",
          borderRadius: "0.2em",
          // Every line gets the box's sides, not only the first and the last.
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }
      : {
          textShadow:
            "0 0 0.12em rgb(0 0 0 / 0.95), 0 0.06em 0.18em rgb(0 0 0 / 0.9)",
        }),
  };
};
