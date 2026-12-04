import { SEERR_REPORT_THROTTLE_MS } from "@/constants/Logs";
import { markExpectedError } from "@/utils/errors";

// Answers Seerr gives in the normal course of business: an expired cookie or
// a refused action, no ratings, a route older servers lack (the caller falls
// back), a request validation the request flow shows.
export const isExpectedSeerrResponse = (
  status: number | undefined,
  method: string | undefined,
  path: string | undefined,
): boolean => {
  if (status === 401 || status === 403) return true;
  if (path?.endsWith("/ratings") && (status === 404 || status === 500))
    return true;
  if (status === 404 && path?.includes("/user/jellyfin")) return true;
  if (status === 404 && path?.endsWith("/auth/jellyfin/quickconnect/initiate"))
    return true;
  if (
    status === 400 &&
    method?.toUpperCase() === "POST" &&
    path?.endsWith("/request")
  )
    return true;
  return false;
};

// The interceptor fires per attempt and React Query retries, so throttle.
const recentSeerrReports = new Map<string, number>();

interface SeerrFailure {
  response?: { status?: number };
  config?: { method?: string; url?: string };
}

export const settleSeerrFailure = <T extends SeerrFailure>(
  error: T,
  report: (error: T) => void,
  now: number = Date.now(),
): void => {
  const status = error.response?.status;
  const method = error.config?.method;
  const path = error.config?.url?.split("?")[0];
  if (isExpectedSeerrResponse(status, method, path)) {
    markExpectedError(error);
    return;
  }
  const key = `${status}|${path}`;
  const last = recentSeerrReports.get(key);
  if (last !== undefined && now - last < SEERR_REPORT_THROTTLE_MS) return;
  recentSeerrReports.set(key, now);
  report(error);
};
