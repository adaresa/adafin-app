import type { CustomHeader } from "./types";

// RFC 7230 token characters.
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

// Headers the app sets itself; a custom one would replace the session token
// and log the user out. X-Emby-* are Jellyfin's aliases for the same.
const RESERVED_HEADER_NAMES = new Set([
  "authorization",
  "x-emby-authorization",
  "x-emby-token",
]);

/** Control characters in a value would let a stored value inject extra headers. */
function hasInvalidHeaderValueCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

// Drops disabled, blank, malformed and (case-insensitively) duplicated rows.
export function normalizeCustomHeaders(
  headers?: CustomHeader[] | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  const seenKeys = new Set<string>();

  for (const header of headers ?? []) {
    if (
      !header ||
      typeof header.key !== "string" ||
      typeof header.value !== "string" ||
      !header.enabled
    ) {
      continue;
    }

    const key = header.key.trim();
    const value = header.value.trim();
    const normalizedKey = key.toLowerCase();

    if (
      HEADER_NAME_RE.test(key) &&
      value &&
      !hasInvalidHeaderValueCharacters(value) &&
      !RESERVED_HEADER_NAMES.has(normalizedKey) &&
      !seenKeys.has(normalizedKey)
    ) {
      result[key] = value;
      seenKeys.add(normalizedKey);
    }
  }

  return result;
}

// For persisting: a half-filled preset must not hold a SecureStore key.
export function usableCustomHeaders(
  headers?: CustomHeader[] | null,
): CustomHeader[] {
  const usableKeys = new Set(Object.keys(normalizeCustomHeaders(headers)));

  return (headers ?? []).filter((header) => {
    const key = header?.key?.trim();
    if (!key || !usableKeys.has(key)) return false;
    // Only the first row of a duplicated name is the one that is sent.
    usableKeys.delete(key);
    return true;
  });
}
