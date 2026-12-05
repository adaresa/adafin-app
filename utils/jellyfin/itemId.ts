import { JELLYFIN_ID_PARAMETER_PATTERN } from "@/constants/Jellyfin";

const JELLYFIN_ID = new RegExp(`^${JELLYFIN_ID_PARAMETER_PATTERN}$`, "i");

/** An id in a form the server reads, whitespace ignored; others get a 400. */
export const isJellyfinId = (value: unknown): value is string =>
  typeof value === "string" && JELLYFIN_ID.test(value.trim());

/** Type and length for the log, never the text, which came from a link. */
export const describeValueShape = (value: unknown): string => {
  if (typeof value === "string") return `string of length ${value.length}`;
  if (Array.isArray(value)) return `array of length ${value.length}`;
  if (value === null) return "null";
  return typeof value;
};
