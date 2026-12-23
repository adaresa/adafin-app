import type { PlayRequest } from "./playRequest";

let openPlayer: ((req: PlayRequest) => boolean) | null = null;

/** The JS player's screen, while it is up, for a video another device asks for. False once it is leaving. */
export const registerOpenPlayer = (play: (req: PlayRequest) => boolean) => {
  openPlayer = play;
  return () => {
    if (openPlayer === play) openPlayer = null;
  };
};

/** False with no player open. */
export const playInOpenPlayer = (req: PlayRequest): boolean =>
  openPlayer?.(req) ?? false;
