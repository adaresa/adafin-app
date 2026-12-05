import { useEffect } from "react";

// A count, not a flag: two players overlap for a moment during a handover.
let openSessions = 0;

/** The returned leave is safe to call twice. */
export const enterVideoSession = (): (() => void) => {
  openSessions += 1;
  let left = false;
  return () => {
    if (left) return;
    left = true;
    openSessions -= 1;
  };
};

/** The server has one session for the app, so the music player checks this for remote commands. */
export const isVideoSessionOpen = (): boolean => openSessions > 0;

export const useVideoSession = (active = true) => {
  useEffect(() => (active ? enterVideoSession() : undefined), [active]);
};
