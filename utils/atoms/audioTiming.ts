import { atom } from "jotai";

/**
 * Seconds the sound is moved, positive is later. For every video until the app closes: it is the
 * headphones or the speaker that run late, not the file.
 */
export const audioTimingAtom = atom(0);
