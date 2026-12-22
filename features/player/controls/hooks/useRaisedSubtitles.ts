import { useEffect } from "react";
import { usePlayerContext } from "../contexts/PlayerContext";

/** The engine's own place for subtitles: the foot of the picture, less the margin from Settings. */
const RESTING_POSITION = 100;
/** Never above the middle, however tall the controls get with large text. */
const HIGHEST_POSITION = 50;

export const subtitlePosition = (covered: number): number =>
  Math.max(
    HIGHEST_POSITION,
    Math.round(RESTING_POSITION - Math.max(0, covered) * RESTING_POSITION),
  );

/** Lifts the subtitles over the controls: `covered` is the share of the screen's height they take, 0 while away. */
export const useRaisedSubtitles = (covered: number): void => {
  const { playerRef, tracksReady } = usePlayerContext();
  const position = subtitlePosition(covered);

  useEffect(() => {
    if (!tracksReady) return;
    const view = playerRef.current;
    void view?.setSubtitlePosition?.(position);
  }, [playerRef, tracksReady, position]);

  // Picture in picture takes the controls away and plays on.
  useEffect(
    () => () => {
      void playerRef.current?.setSubtitlePosition?.(RESTING_POSITION);
    },
    [playerRef],
  );
};
