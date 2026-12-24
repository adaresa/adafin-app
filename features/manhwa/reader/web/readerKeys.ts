export type ReaderAction =
  | "close"
  | "next"
  | "previous"
  | "chapters"
  | "fullScreen"
  | "wider"
  | "narrower";

/** The key each control's tooltip names. */
export const KEY_OF: Record<Exclude<ReaderAction, "close">, string> = {
  next: "→",
  previous: "←",
  chapters: "C",
  fullScreen: "F",
  wider: "+",
  narrower: "−",
};

const ACTIONS: Record<string, ReaderAction> = {
  Escape: "close",
  ArrowRight: "next",
  ArrowLeft: "previous",
  c: "chapters",
  f: "fullScreen",
  "+": "wider",
  "=": "wider",
  "-": "narrower",
};

/** How far a key scrolls, in screens; the ends are infinite. */
const SCROLLS: Record<string, number> = {
  ArrowDown: 0.15,
  ArrowUp: -0.15,
  PageDown: 0.85,
  PageUp: -0.85,
  " ": 0.85,
  End: Number.POSITIVE_INFINITY,
  Home: Number.NEGATIVE_INFINITY,
};

type Key = Pick<
  KeyboardEvent,
  "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "repeat"
>;

const withCommand = (event: Key) =>
  event.ctrlKey || event.metaKey || event.altKey;

/** A held key counts once, or it would run through the chapters. */
export const readerAction = (event: Key): ReaderAction | undefined =>
  withCommand(event) || event.repeat
    ? undefined
    : ACTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key];

export const readerScroll = (event: Key): number | undefined => {
  if (withCommand(event)) return undefined;
  const screens = SCROLLS[event.key];
  return event.key === " " && event.shiftKey ? -screens : screens;
};
