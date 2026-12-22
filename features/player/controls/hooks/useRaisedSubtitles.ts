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

/**
 * Lifts the subtitles over the controls: `covered` is the share of the screen's
 * height they take, 0 while away. `hidden` takes the subtitles out of the way.
 */
export const useRaisedSubtitles = ({
  covered,
  hidden = false,
}: {
  covered: number;
  hidden?: boolean;
}): void => {
  const { playerRef, tracksReady } = usePlayerContext();
  const position = hidden ? OUT_OF_SIGHT : subtitlePosition(covered);
  const lastPosition = useRef(RESTING_POSITION);

  useEffect(() => {
    if (!tracksReady) return;
    const move = () => {
      lastPosition.current = position;
      void playerRef.current?.setSubtitlePosition?.(position);
    };
    // Up at once, down only when the controls have faded.
    if (hidden || position <= lastPosition.current) {
      move();
      return;
    }
    const down = setTimeout(move, PLAYER_CHROME.SUBTITLE_DROP_MS);
    return () => clearTimeout(down);
  }, [playerRef, tracksReady, position, hidden]);

  // Picture in picture takes the controls away and plays on.
  useEffect(
    () => () => {
      void playerRef.current?.setSubtitlePosition?.(RESTING_POSITION);
    },
    [playerRef],
  );
};
