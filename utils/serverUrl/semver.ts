const normalize = (version: string): string =>
  version.trim().replace(/^v/i, "");

/** Null when the string doesn't start with a number. */
const parseSegments = (version: string): number[] | null => {
  const segments = normalize(version).split(".");
  if (!Number.isFinite(Number.parseInt(segments[0] ?? "", 10))) return null;
  // 0 for a non-numeric segment, so `2.0.0-beta` is 2.0.0.
  return segments.map((segment) => Number.parseInt(segment, 10) || 0);
};

/**
 * Numeric, so `2.10.0` is not below `2.0.0`. A version with no leading number
 * (Seerr's `develop-<commit>` builds) is unknown, not old: never below.
 */
export function isVersionBelow(version: string, minimum: string): boolean {
  const a = parseSegments(version);
  const b = parseSegments(minimum);
  if (!a || !b) return false;

  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}
