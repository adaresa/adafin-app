import {
  REQUESTS_DOWNLOADING_REFRESH_MS,
  REQUESTS_WAITING_MAX_AGE_MS,
  REQUESTS_WAITING_REFRESH_MS,
} from "@/constants/Search";
import { requestDownloads } from "@/features/seerr/requestCard";
import type { MediaRequest } from "@/features/seerr/types";
import { followsDownload, requestRowState } from "./requestStatus";

/**
 * How soon to ask for the requests again: often while something downloads, now
 * and then while one just approved may start to. One approved long ago waits
 * for its release or a copy, for which the next visit is soon enough.
 */
export const requestsPoll = (
  requests: readonly MediaRequest[],
  now = Date.now(),
): number | false => {
  const downloading = requests.some(
    (request) =>
      followsDownload(requestRowState(request)) &&
      requestDownloads(request).length > 0,
  );
  if (downloading) return REQUESTS_DOWNLOADING_REFRESH_MS;
  const starting = requests.some(
    (request) =>
      requestRowState(request) === "approved" &&
      now - Date.parse(request.updatedAt ?? request.createdAt ?? "") <
        REQUESTS_WAITING_MAX_AGE_MS,
  );
  return starting ? REQUESTS_WAITING_REFRESH_MS : false;
};
