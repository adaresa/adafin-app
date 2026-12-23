import type { ViewInstance } from "react-native";
import { requestTVFocus } from "./requestTVFocus";

/**
 * One request races the fade and the native focus engine and sometimes does
 * nothing, and Android TV takes none for a moment after a modal closes.
 */
export const TV_FOCUS_ATTEMPTS_MS = [50, 120, 220, 350, 550, 800];

let held: ViewInstance | null = null;
let moves = 0;
const listeners = new Set<() => void>();

/** A page's cards and buttons report the focus here as they get it; a panel's rows don't. */
export const rememberTVFocus = (view: ViewInstance | null) => {
  held = view;
  moves += 1;
  for (const listener of listeners) listener();
};

/** Calls back when a card or a button of a page gets the focus. */
export const onTVFocusMove = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Grows with every card and button that gets the focus. */
export const tvFocusMoves = () => moves;

/**
 * Android TV leaves nothing focused when a modal route closes. Call as the
 * modal opens; the answer gives the focus back to what held it then, unless
 * something on the page takes it first.
 */
export const keepTVFocusOpener = (): (() => void) => {
  const opener = held;
  return () => {
    const before = moves;
    for (const delay of TV_FOCUS_ATTEMPTS_MS) {
      setTimeout(() => {
        if (moves === before) requestTVFocus(opener);
      }, delay);
    }
  };
};
