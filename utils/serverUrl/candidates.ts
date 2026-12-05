/**
 * Loose user input to full URLs to probe, https first, keeping any port and
 * path. Unlike the Jellyfin SDK's `getAddressCandidates` it adds no
 * Jellyfin ports, so it suits any service.
 */

// Query and fragment are matched but dropped: they would corrupt the paths the probes append.
const URL_RE =
  /^(?:(https?):\/\/)?([^/:\s?#]+)(?::(\d+))?(\/[^?#]*)?(?:[?#].*)?$/i;

export interface ParsedServerInput {
  scheme?: "http" | "https";
  host: string;
  port?: string;
  /** Without a trailing slash; "" when none. */
  path: string;
}

function normalizePath(path?: string): string {
  if (!path || path === "/") return "";
  return path.replace(/\/+$/, "");
}

export function parseServerInput(input: string): ParsedServerInput | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const match = URL_RE.exec(trimmed);
  if (!match) return null;

  const [, scheme, host, port, rawPath] = match;
  return {
    scheme: scheme ? (scheme.toLowerCase() as "http" | "https") : undefined,
    host: host.toLowerCase(),
    port,
    path: normalizePath(rawPath),
  };
}

function buildUrl(
  scheme: "http" | "https",
  host: string,
  port: string | undefined,
  path: string,
): string {
  return `${scheme}://${host}${port ? `:${port}` : ""}${path}`;
}

/**
 * A typed scheme is the only candidate: upgrading `http://` would let anything
 * answering on 443 hijack the choice. Otherwise https, then http.
 */
export function getServerUrlCandidates(input: string): string[] {
  const parsed = parseServerInput(input);
  if (!parsed) return [];

  const { scheme, host, port, path } = parsed;

  const schemes = scheme ? [scheme] : (["https", "http"] as const);

  // The loose pattern lets through a port past 65535 or a bad host; probing
  // those would report "unreachable" for an address that needs correcting.
  return schemes.map((s) => buildUrl(s, host, port, path)).filter(isHttpUrl);
}

/** The scheme is checked because a bare `localhost:8096` parses, with `localhost:` as its scheme. */
export function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The URL an address stands for when no server answered. Null without a typed
 * scheme: only a probe can tell https from http, and a guess would be stored as known.
 */
export function getExplicitServerUrl(input: string): string | null {
  if (!parseServerInput(input)?.scheme) return null;

  return getServerUrlCandidates(input).at(0) ?? null;
}
