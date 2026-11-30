/**
 * AdaFin: crash reporting is removed (FORK.md, "Sentry"). This module keeps
 * the names upstream's call sites use, so they merge unchanged, and none of
 * them sends anything anywhere. `adafin/scripts/check-fork.ts` fails CI if an
 * `@sentry` import comes back.
 *
 * The files that imported `@sentry/react-native` directly import this module
 * as `Sentry` instead, so `Sentry.captureException` and friends resolve here.
 */
import { REDACTED_SERVER } from "@/constants/Sentry";
import { redactCredentials } from "@/utils/redactCredentials";

export type SeverityLevel =
  | "fatal"
  | "error"
  | "warning"
  | "log"
  | "info"
  | "debug";

export type Breadcrumb = {
  type?: string;
  category?: string;
  level?: SeverityLevel;
  message?: string;
  data?: Record<string, unknown>;
};

export type Scope = {
  setContext: (name: string, context: Record<string, unknown> | null) => void;
  setFingerprint: (fingerprint: string[]) => void;
  setTag: (key: string, value: string) => void;
  setExtra: (key: string, extra: unknown) => void;
  setLevel: (level: SeverityLevel) => void;
};

const scope: Scope = {
  setContext: () => {},
  setFingerprint: () => {},
  setTag: () => {},
  setExtra: () => {},
  setLevel: () => {},
};

export const captureException = (_exception: unknown): string => "";

export const addBreadcrumb = (_breadcrumb: Breadcrumb): void => {};

/** Runs the callback, so the bookkeeping around a report still happens. */
export const withScope = <T>(callback: (scope: Scope) => T): T =>
  callback(scope);

/** Upstream's developer switch for test events; never on here. */
export const sentryDebugInDev = false;

export const initializeSentryIfConsented = (): void => {};

export const wrapRootIfSentryEnabled = <T>(component: T): T => component;

export const applySentryConsent = (_enabled: boolean): void => {};

// What follows is upstream's scrubber, kept because it has no SDK in it and
// upstream's tests use it to pin what a log line looks like once private
// addresses are removed. Nothing in the app sends it anywhere.

const MEDIA_FILENAME_PATTERN =
  /([/\\])([^/\\"\n]+)\.(mp4|mkv|m4v|mov|avi|webm|mpg|mpeg|wmv|flv|m2ts|mts|m3u8|mpd|mp3|m4a|m4b|flac|aac|ogg|oga|opus|wav|wma|srt|ass|ssa|vtt|sub|idx|jpg|jpeg|png|webp|gif|bif|nfo)\b/gi;
const SCHEMELESS_HOST_PATTERN =
  /((?:failed to connect to|unable to resolve host)[: ]+["']?)[^\s"']+/gi;
const IPV4_PATTERN = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;

const scrubUrl = (value: string): string =>
  redactCredentials(
    value
      .replace(/((?:https?|wss?):\/\/[^\s"'?]+)\?[^\s"']*/g, "$1")
      .replace(/((?:https?|wss?):\/\/)[^/\s"']+/g, `$1${REDACTED_SERVER}`),
  )
    .replace(SCHEMELESS_HOST_PATTERN, `$1${REDACTED_SERVER}`)
    .replace(IPV4_PATTERN, "[ip]")
    .replace(MEDIA_FILENAME_PATTERN, "$1[media].$3");

export const scrubDeep = (
  value: unknown,
  seen = new WeakSet<object>(),
): unknown => {
  if (typeof value === "string") {
    return scrubUrl(value);
  }
  if (value !== null && typeof value === "object") {
    if (seen.has(value)) {
      return value;
    }
    seen.add(value);
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        value[i] = scrubDeep(value[i], seen);
      }
    } else {
      const record = value as Record<string, unknown>;
      for (const key of Object.keys(record)) {
        record[key] = scrubDeep(record[key], seen);
      }
    }
  }
  return value;
};
