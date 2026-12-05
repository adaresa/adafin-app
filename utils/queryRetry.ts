import { onlineManager } from "@tanstack/react-query";
import { MAX_QUERY_RETRIES } from "@/constants/Query";
import { isStaleIdError } from "@/utils/errors";

/** No retry offline, nor for a stale id, which the server answers the same way every time. */
export const shouldRetryQuery = (
  failureCount: number,
  error: unknown,
): boolean => {
  if (!onlineManager.isOnline()) return false;
  if (isStaleIdError(error)) return false;
  return failureCount < MAX_QUERY_RETRIES;
};
