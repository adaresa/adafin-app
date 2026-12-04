import { MAX_SESSION_REPORT_KEYS } from "@/constants/Logs";
import {
  describeHttpError,
  type HttpErrorDescription,
  isStaleIdError,
} from "@/utils/errors";
import { writeToLog } from "@/utils/log";

// A renamed library fails every query built from the cached list, so log once per key.
const loggedStaleIds = new Set<string>();

// The log can end up in a public issue: route template and status only, never the url,
// id or body.
const logStaleId = (
  source: "query" | "mutation",
  name: string | undefined,
  http: HttpErrorDescription,
) => {
  const dedupeKey = [source, name ?? "?", http.method, http.path].join("|");
  if (loggedStaleIds.has(dedupeKey)) return;
  // Past the cap the dedupe goes, not the lines.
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

/** Query client `onError`: only stale ids are logged here, the rest where handled. */
export const reportDataError = (
  source: "query" | "mutation",
  key: readonly unknown[] | undefined,
  error: unknown,
) => {
  // Later key elements can carry search text or titles.
  const name = typeof key?.[0] === "string" ? key[0] : undefined;
  const http = describeHttpError(error);
  if (http && isStaleIdError(error)) logStaleId(source, name, http);
};
