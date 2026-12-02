import { MAX_SESSION_REPORT_KEYS } from "@/constants/Logs";
import {
  describeHttpError,
  type HttpErrorDescription,
  isStaleIdError,
} from "@/utils/errors";
import { writeToLog } from "@/utils/log";

// A library renamed while the app was closed fails every query built from the
// cached list, on every screen that mounts one, so the log says it once per
// session per (source, query, method, route).
const loggedStaleIds = new Set<string>();

// The log can be exported and attached to a public issue, so the line names
// the query and gives the request's route as templated and its status: never
// the url, the id or the body.
const logStaleId = (
  source: "query" | "mutation",
  name: string | undefined,
  http: HttpErrorDescription,
) => {
  const dedupeKey = [source, name ?? "?", http.method, http.path].join("|");
  if (loggedStaleIds.has(dedupeKey)) return;
  // Past the cap a new key is logged without being remembered: the session
  // loses the dedupe, not the lines.
  if (loggedStaleIds.size < MAX_SESSION_REPORT_KEYS) {
    loggedStaleIds.add(dedupeKey);
  }
  writeToLog("WARN", "Asked for an id the server no longer has", {
    source,
    key: name,
    method: http.method,
    route: http.path,
    status: http.status,
  });
};

/**
 * The QueryCache and MutationCache `onError` of the app's query client. Only
 * an id the server no longer has is logged here; every other failure is
 * logged, or shown, where it is handled.
 */
export const reportDataError = (
  source: "query" | "mutation",
  key: readonly unknown[] | undefined,
  error: unknown,
) => {
  // Only the key's first element (the query's name): later elements can carry
  // search text or item titles.
  const name = typeof key?.[0] === "string" ? key[0] : undefined;
  const http = describeHttpError(error);
  if (http && isStaleIdError(error)) logStaleId(source, name, http);
};
