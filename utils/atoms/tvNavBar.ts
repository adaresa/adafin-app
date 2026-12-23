import { atom } from "jotai";

/** Home runs under the tab bar: once it has scrolled, the bar steps aside until the remote reaches it. */
export const tvHomeScrolledAtom = atom(false);

/** The remote has come up to the tab bar: Home goes back to its top. */
export const TV_NAV_BAR_FOCUSED = "tvNavBarFocused";
/** Puts the focus on the tab bar. */
export const FOCUS_TV_NAV_BAR = "focusTVNavBar";
