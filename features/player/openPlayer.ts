import type { PlayRequest } from "./playRequest";

let openPlayer: ((req: PlayRequest) => void) | null = null;

/** The JS player's screen, while it is up, for a video another device asks for. */
export const registerOpenPlayer = (play: (req: PlayRequest) => void) => {
  openPlayer = play;
  return () => {
    if (openPlayer === play) openPlayer = null;
  };
};

/** False with no player open. */
export const playInOpenPlayer = (req: PlayRequest): boolean => {
  if (!openPlayer) return false;
  openPlayer(req);
  return true;
};
