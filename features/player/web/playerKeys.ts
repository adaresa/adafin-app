export type PlayerCommand =
  | "togglePlay"
  | "back"
  | "forward"
  | "louder"
  | "quieter"
  | "mute"
  | "fullScreen"
  | "skip"
  | "next"
  | "subtitles"
  | "escape"
  /** To this tenth of the video. */
  | { tenth: number };

const KEYS: Record<string, PlayerCommand> = {
  " ": "togglePlay",
  k: "togglePlay",
  ArrowLeft: "back",
  j: "back",
  ArrowRight: "forward",
  l: "forward",
  ArrowUp: "louder",
  ArrowDown: "quieter",
  m: "mute",
  f: "fullScreen",
  s: "skip",
  n: "next",
  c: "subtitles",
  Escape: "escape",
};

/** What a held key may do over and over. */
const REPEATS = new Set<PlayerCommand>([
  "back",
  "forward",
  "louder",
  "quieter",
]);

interface Key {
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** What has the focus, by its tag. */
  on: string;
  inMenu: boolean;
}

/** What a key asks of the player, or null where the browser or the focused control should have it. */
export const playerCommand = (key: Key): PlayerCommand | null => {
  if (key.ctrlKey || key.metaKey || key.altKey) return null;
  if (key.key === " " && key.on === "BUTTON") return null;
  // Typing finds an entry in a list.
  if (key.key.length === 1 && key.on === "SELECT") return null;
  if (key.key.startsWith("Arrow")) {
    if (key.inMenu || key.on === "INPUT" || key.on === "SELECT") return null;
  }
  const command: PlayerCommand | undefined = /^\d$/.test(key.key)
    ? { tenth: Number(key.key) }
    : (KEYS[key.key] ?? KEYS[key.key.toLowerCase()]);
  if (!command || (key.repeat && !REPEATS.has(command))) return null;
  return command;
};
