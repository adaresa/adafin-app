/** A run of a line that is drawn the same way. */
export interface CuePart {
  text: string;
  italic: boolean;
}

export interface Cue {
  parts: CuePart[];
  /** In seconds. */
  start: number;
  end: number;
  /** At the head of the picture, where the file keeps it off something. */
  top: boolean;
}

/** The server's own form of a subtitle file (`Stream.js`). */
export interface TrackEvent {
  Text: string;
  StartPositionTicks: number;
  EndPositionTicks: number;
}

const TICKS_PER_SECOND = 10_000_000;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

/** Text as it is read, with the italics kept and every other mark-up left out. */
export const parseCueText = (raw: string): CuePart[] => {
  const pieces = raw
    .replace(/\{\\i1\}/g, "<i>")
    .replace(/\{\\i0\}/g, "</i>")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/\\N|\\n|<br\s*\/?>|\r\n?/gi, "\n")
    .replace(/\\h/g, " ")
    .trim()
    // "<3" is text: only a letter starts a tag.
    .split(/(<\/?[a-z][^>]*>)/i);
  const parts: CuePart[] = [];
  let italic = false;
  for (const piece of pieces) {
    const tag = /^<(\/?)([a-z]+)/i.exec(piece);
    if (tag) {
      if (/^(i|em)$/i.test(tag[2])) italic = tag[1] === "";
      continue;
    }
    if (!piece) continue;
    const text = piece.replace(
      /&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,
      (entity) => ENTITIES[entity],
    );
    const last = parts.at(-1);
    if (last?.italic === italic) last.text += text;
    else parts.push({ text, italic });
  }
  return parts;
};

export const parseCues = (events: TrackEvent[]): Cue[] =>
  events
    .map((event) => ({
      parts: parseCueText(event.Text),
      start: event.StartPositionTicks / TICKS_PER_SECOND,
      end: event.EndPositionTicks / TICKS_PER_SECOND,
      top: /\{\\an[789]\}/.test(event.Text),
    }))
    .filter((cue) => cue.parts.some(({ text }) => text.trim()));

export const cuesAt = (cues: Cue[], time: number): Cue[] =>
  cues.filter((cue) => time >= cue.start && time < cue.end);
