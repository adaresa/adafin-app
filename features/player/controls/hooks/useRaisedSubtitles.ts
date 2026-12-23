import { atom, useSetAtom } from "jotai";
import { useEffect, useRef } from "react";
import { PLAYER_CHROME } from "../constants";
import { usePlayerContext } from "../contexts/PlayerContext";

/** The engine's own place for subtitles: the foot of the picture, less the margin from Settings. */
const RESTING_POSITION = 100;
/** Past the foot of the picture, where none of them shows. */
const OUT_OF_SIGHT = 150;
/** Never above the middle, however tall the controls get with large text. */
const HIGHEST_POSITION = 50;

export const subtitlePosition = (covered: number): number =>
  Math.max(
    HIGHEST_POSITION,
    Math.round(RESTING_POSITION - Math.max(0, covered) * RESTING_POSITION),
  );

/** Two lines at the normal size and some air, as a share of the screen's height. */
const TWO_LINES = 0.135;

/** The largest subtitle size whose two lines fit in `room`; never below the normal one. */
export const largestSizeIn = (room: number): number =>
  Math.max(1, room / TWO_LINES);

/** What the controls leave room for. Read where the size from Settings is applied. */
export const subtitleSizeLimitAtom = atom(Number.POSITIVE_INFINITY);

/**
 * Lifts the subtitles over the controls: `covered` is the share of the screen's
 * height they take, 0 while away. `room` is the share between them and the center buttons, where
 * larger subtitles shrink to fit. `hidden` takes the subtitles out of the way.
 */
export const useRaisedSubtitles = ({
  covered,
  room = Number.POSITIVE_INFINITY,
  hidden = false,
}: {
  covered: number;
  room?: number;
  hidden?: boolean;
}): void => {
  const { playerRef, tracksReady } = usePlayerContext();
  const position = hidden ? OUT_OF_SIGHT : subtitlePosition(covered);
  const sizeLimit = largestSizeIn(room);
  const setSizeLimit = useSetAtom(subtitleSizeLimitAtom);
  const lastPosition = useRef(RESTING_POSITION);

  useEffect(() => {
    if (!tracksReady) return;
    const move = () => {
      lastPosition.current = position;
      setSizeLimit(sizeLimit);
      console.log(`[walk] subtitles to ${position}`);
      void playerRef.current
        ?.setSubtitlePosition?.(position)
        ?.then(() => console.log(`[walk] subtitles at ${position}`));
    };
    // Up at once, down only when the controls have faded.
    if (hidden || position <= lastPosition.current) {
      move();
      return;
    }
    const down = setTimeout(move, PLAYER_CHROME.SUBTITLE_DROP_MS);
    return () => clearTimeout(down);
  }, [playerRef, tracksReady, position, sizeLimit, setSizeLimit, hidden]);

  // Picture in picture takes the controls away and plays on.
  useEffect(
    () => () => {
      setSizeLimit(Number.POSITIVE_INFINITY);
      void playerRef.current?.setSubtitlePosition?.(RESTING_POSITION);
    },
    [playerRef, setSizeLimit],
  );
};
