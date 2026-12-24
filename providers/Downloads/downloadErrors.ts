import { isGatewayStatus } from "@/utils/errors";

/**
 * "environment": the user's network, storage or server proxy, kept in the local log only.
 * "report": anything else, reported under `detail`.
 */
type DownloadErrorClass =
  | { kind: "environment" }
  | { kind: "report"; detail: string };

// Native errors are plain strings, so user-environment failures are told by keyword:
// connectivity, a full disk, a TLS connection broken mid-transfer, and transfers cut on the way
// ("stream was reset", "unexpected end of stream", "cannot parse response"). iOS words its
// errors in the user's language, so only the English wording is caught.
const ENVIRONMENT_PATTERN =
  /connect|network|internet|offline|time.?out|timed out|unreachable|resolve|dns|route|\bssl\b|\btls\b|handshake|certificate|stream was reset|unexpected end of stream|cannot parse response/i;

const NO_SPACE_PATTERN =
  /no space|enospc|disk full|not enough (?:free )?space|insufficient storage/i;

// "HTTP error: 500 ..." on Android, "HTTP error: 500" and "Server responded with HTTP 500" on iOS.
const HTTP_STATUS_PATTERN = /\bHTTP(?: error:)? (\d{3})\b/i;

/**
 * Sorted as the same failure from axios is: a gateway status is the server unreachable, a 401 an
 * ended session (neither reported). Other statuses are reported by status alone, since the
 * reason phrase varies by server and HTTP version.
 */
export const classifyDownloadError = (error: string): DownloadErrorClass => {
  const status = Number(HTTP_STATUS_PATTERN.exec(error)?.[1]);
  if (status) {
    if (status === 401 || isGatewayStatus(status)) {
      return { kind: "environment" };
    }
    return { kind: "report", detail: `HTTP error: ${status}` };
  }
  if (ENVIRONMENT_PATTERN.test(error) || NO_SPACE_PATTERN.test(error)) {
    return { kind: "environment" };
  }
  return { kind: "report", detail: error };
};

/** Why a download failed, as the user is told: a sentence of home.downloads.failure. */
export type DownloadFailureReason = {
  kind: "conversion" | "refused" | "no_space" | "connection" | "other";
  status?: number;
};

/**
 * A gateway status is the server out of reach. Any other 5xx on a transcoded download is one the
 * server could not convert, and the original at Max quality downloads all the same.
 */
export const downloadFailureReason = (
  error: string,
  transcoded: boolean,
): DownloadFailureReason => {
  const status = Number(HTTP_STATUS_PATTERN.exec(error)?.[1]);
  if (status) {
    if (isGatewayStatus(status)) {
      return { kind: "connection" };
    }
    if (transcoded && status >= 500) {
      return { kind: "conversion" };
    }
    return { kind: "refused", status };
  }
  if (NO_SPACE_PATTERN.test(error)) {
    return { kind: "no_space" };
  }
  if (ENVIRONMENT_PATTERN.test(error)) {
    return { kind: "connection" };
  }
  return { kind: "other" };
};

/**
 * Why a finished download could not be recorded. The store only says that a value was not set,
 * and on a device that is a full disk.
 */
export const notRecordedReason = (error: unknown): DownloadFailureReason => ({
  kind: /failed to set value/i.test(String(error)) ? "no_space" : "other",
});

/**
 * Why a download whose response ended cleanly is still cut short. A transcode ends where its
 * encoder stopped; the source file only stops early when something on the way cut it.
 */
export const cutShortReason = (transcoded: boolean): DownloadFailureReason => ({
  kind: transcoded ? "conversion" : "connection",
});
