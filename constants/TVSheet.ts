export const TVSheetTiming = {
  fadeInMs: 250,
  slideInMs: 300,
  /** So the sheet has laid out before its cards mount. */
  contentDelayMs: 100,
  /** So the cards exist before focus moves to the current one. */
  focusDelayMs: 50,
  /** On opening and after a tab switch. */
  tabContentDelayMs: 50,
} as const;
