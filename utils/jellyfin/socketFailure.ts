import { writeErrorLog, writeToLog } from "@/utils/log";

/**
 * `cause` is a fixed vocabulary plus numbers, safe to send and to group by;
 * `environment` means the user's proxy, not the app.
 */
export type SocketFailure = { cause: string; environment: boolean };

// A non-101 upgrade answer: OkHttp on Android, SocketRocket on Apple.
const HANDSHAKE_STATUS_PATTERNS = [
  /Expected HTTP 101 response but was '(\d{3})/i,
  /bad response code from server:? ?(\d{3})/i,
];

// Order matters: a TLS failure also mentions the connection.
const CAUSE_PATTERNS: [string, RegExp][] = [
  ["handshake-invalid", /Sec-WebSocket/i],
  ["tls", /\bssl\b|\btls\b|certificate|handshake|trust anchor/i],
  ["timeout", /time.?out|timed out/i],
  ["dns", /resolve host|hostname|nodename nor servname|\bdns\b/i],
  [
    "connection",
    /connect|refused|unreachable|reset|network|socket|broken pipe|closed|\beof\b|end of stream/i,
  ],
];

// React Native puts 1006 on every failed socket's close, so it says nothing.
const CLOSE_ABNORMAL = 1006;

/**
 * The native message is only matched, never passed on: it can quote the host
 * and the user's proxy headers. A 4xx/5xx upgrade answer while HTTP works is a
 * proxy that does not forward WebSocket upgrades.
 */
export const describeSocketFailure = (
  message: unknown,
  closeCode?: unknown,
): SocketFailure => {
  const text = typeof message === "string" ? message : "";
  for (const pattern of HANDSHAKE_STATUS_PATTERNS) {
    const status = Number(pattern.exec(text)?.[1]);
    if (status) {
      return {
        cause: `handshake-http-${status}`,
        environment: status >= 400,
      };
    }
  }
  for (const [cause, pattern] of CAUSE_PATTERNS) {
    if (pattern.test(text)) return { cause, environment: false };
  }
  if (
    typeof closeCode === "number" &&
    Number.isInteger(closeCode) &&
    closeCode > 0 &&
    closeCode !== CLOSE_ABNORMAL
  ) {
    return { cause: `close-${closeCode}`, environment: false };
  }
  return { cause: text ? "other" : "unknown", environment: false };
};

/**
 * React Native's error event is empty: the message comes as the `reason` of
 * the close right after it (an error `message` wins if present), so call
 * `describe` after both, not from the error handler.
 */
export const createSocketFailureRecorder = () => {
  let message: unknown;
  let closeCode: unknown;
  return {
    error: (event: unknown) => {
      message = (event as { message?: unknown } | null)?.message ?? message;
    },
    close: (event: unknown) => {
      const close = event as { reason?: unknown; code?: unknown } | null;
      message ??= close?.reason;
      closeCode = close?.code;
    },
    describe: (): SocketFailure => describeSocketFailure(message, closeCode),
  };
};

/**
 * Fast socket retries failed although the server answers HTTP. Proxy refusals
 * stay in the local log, so app bugs do not hide among them.
 */
export const reportSocketFastRetriesExhausted = (
  failure: SocketFailure,
): void => {
  if (failure.environment) {
    writeToLog(
      "WARN",
      "WebSocket upgrade refused by the server's proxy",
      failure.cause,
    );
    return;
  }
  writeErrorLog(
    "WebSocket fast reconnects exhausted while server is reachable; slow retries continue",
    failure.cause,
  );
};
